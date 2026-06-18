"""
ChangeSage scheduler -- fixed for SQLite concurrency.

Key fix: each monitor gets its own DB session + immediate commit,
so no long-running transaction blocks background AI summary tasks.
"""
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy.orm import Session
from models import Monitor, User, PageSnapshot, Change
from database import SessionLocal
from services.fetcher import fetch_page
from services.differ import compare_texts
from services.summarizer import summarize_changes
import asyncio
from datetime import datetime, timezone
import traceback
import logging

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


def start_scheduler():
    scheduler.add_job(check_all, "interval", minutes=10, id="check_all")
    scheduler.start()
    logger.info("Scheduler started (10min interval)")


def stop_scheduler():
    scheduler.shutdown(wait=False)
    logger.info("Scheduler stopped")


async def check_all():
    """Iterate all active monitors. Each gets its own session to avoid lock contention."""
    db = SessionLocal()
    try:
        monitors = db.query(Monitor).filter(Monitor.is_active == True).all()
    finally:
        db.close()

    if not monitors:
        return

    now = datetime.now(timezone.utc)
    for m in monitors:
        if m.last_checked_at and (now - m.last_checked_at).total_seconds() < m.frequency:
            continue
        try:
            await asyncio.wait_for(check_one_monitor(m), timeout=300)
        except asyncio.TimeoutError:
            logger.warning(f"TIMEOUT checking {m.url}")
        except Exception:
            logger.error(f"check failed for {m.url}", exc_info=True)


async def check_one_monitor(monitor: Monitor):
    """
    Check a single monitor with its OWN session.
    Commits immediately after each write, so background summary tasks
    never wait on a transaction lock.
    """
    db = SessionLocal()
    try:
        page = await fetch_page(monitor.url, monitor.selector)
        snapshot = PageSnapshot(
            monitor_id=monitor.id, html=page.html, text=page.text,
            fetched_at=page.fetched_at, status_code=page.status_code
        )
        db.add(snapshot)

        prev = db.query(PageSnapshot).filter(
            PageSnapshot.monitor_id == monitor.id,
            PageSnapshot.id != snapshot.id
        ).order_by(PageSnapshot.fetched_at.desc()).first()

        monitor_obj = db.query(Monitor).filter(Monitor.id == monitor.id).first()
        if monitor_obj:
            monitor_obj.last_checked_at = page.fetched_at

        db.commit()

        has_changes = False
        change_id = None
        user_id = monitor.user_id
        monitor_url = monitor.url
        monitor_name = monitor.name
        added_str = None
        removed_str = None
        changed_str = None

        if prev and prev.status_code == 200 and page.status_code == 200:
            result = compare_texts(prev.text or "", page.text or "")
            if result.has_changes:
                sep = "\n"
                added_str = sep.join(result.added_lines) if result.added_lines else None
                removed_str = sep.join(result.removed_lines) if result.removed_lines else None
                changed_str = sep.join(result.changed_sections) if result.changed_sections else None

                change = Change(
                    monitor_id=monitor.id,
                    old_snapshot_id=prev.id,
                    new_snapshot_id=snapshot.id,
                    added_lines=added_str,
                    removed_lines=removed_str,
                    changed_sections=changed_str
                )
                db.add(change)

                # Update last_changed_at on the monitor
                if monitor_obj:
                    monitor_obj.last_changed_at = page.fetched_at

                db.commit()
                change_id = change.id
                has_changes = True

    finally:
        db.close()

    if has_changes and change_id:
        user_db = SessionLocal()
        try:
            user = user_db.query(User).filter(User.id == user_id).first()
            api_key = user.deepseek_api_key if user else None
        finally:
            user_db.close()

        if api_key:
            asyncio.create_task(_do_summary(
                change_id=change_id,
                user_id=user_id,
                api_key=api_key,
                url=monitor_url,
                name=monitor_name,
                added=added_str or "",
                removed=removed_str or "",
                changed=changed_str or ""
            ))


async def _do_summary(change_id: int, user_id: int, api_key: str,
                      url: str, name: str, added: str, removed: str, changed: str):
    """Background task: AI summary with its own session. Safe because main already committed."""
    db = SessionLocal()
    try:
        summary = await summarize_changes(
            api_key=api_key, url=url, name=name,
            added=added, removed=removed, changed=changed
        )
        if summary:
            change = db.query(Change).filter(Change.id == change_id).first()
            if change:
                change.ai_summary = summary
            user = db.query(User).filter(User.id == user_id).first()
            if user:
                user.ai_summaries_used = (user.ai_summaries_used or 0) + 1
            db.commit()
    except Exception:
        logger.error(f"AI summary background failed for change {change_id}", exc_info=True)
        db.rollback()
    finally:
        db.close()
