from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional, List
from database import get_db
from models import Monitor, Change, User, PageSnapshot
from auth import get_current_user_id

router = APIRouter()

PLAN_LIMITS = {"free": 3, "pro": 50, "business": 200}

class MonitorCreate(BaseModel):
    url: str
    name: str
    frequency: int = 3600
    selector: Optional[str] = None

class MonitorUpdate(BaseModel):
    name: Optional[str] = None
    frequency: Optional[int] = None
    selector: Optional[str] = None
    is_active: Optional[bool] = None

@router.get("/")
def list_monitors(user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    monitors = db.query(Monitor).filter(Monitor.user_id == user_id).order_by(Monitor.created_at.desc()).all()
    return [_monitor_dict(m) for m in monitors]

@router.post("/")
def create_monitor(req: MonitorCreate, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    limit = PLAN_LIMITS.get(user.plan, 3)
    active_count = db.query(Monitor).filter(Monitor.user_id == user_id, Monitor.is_active == True).count()
    if active_count >= limit:
        raise HTTPException(status_code=403, detail=f"Plan limit reached ({limit} monitors). Upgrade to add more.")
    monitor = Monitor(user_id=user_id, url=req.url, name=req.name, frequency=req.frequency, selector=req.selector)
    db.add(monitor)
    user.monitors_used = user.monitors_used + 1
    db.commit()
    db.refresh(monitor)
    return _monitor_dict(monitor)

@router.get("/{monitor_id}")
def get_monitor(monitor_id: int, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    monitor = db.query(Monitor).filter(Monitor.id == monitor_id, Monitor.user_id == user_id).first()
    if not monitor:
        raise HTTPException(status_code=404)
    return _monitor_dict(monitor)

@router.patch("/{monitor_id}")
def update_monitor(monitor_id: int, req: MonitorUpdate, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    monitor = db.query(Monitor).filter(Monitor.id == monitor_id, Monitor.user_id == user_id).first()
    if not monitor:
        raise HTTPException(status_code=404)
    for k, v in req.model_dump(exclude_unset=True).items():
        setattr(monitor, k, v)
    db.commit()
    db.refresh(monitor)
    return _monitor_dict(monitor)

@router.delete("/{monitor_id}")
def delete_monitor(monitor_id: int, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    monitor = db.query(Monitor).filter(Monitor.id == monitor_id, Monitor.user_id == user_id).first()
    if not monitor:
        raise HTTPException(status_code=404)
    # Delete related changes and snapshots first (foreign key constraints)
    db.query(Change).filter(Change.monitor_id == monitor_id).delete()
    db.query(PageSnapshot).filter(PageSnapshot.monitor_id == monitor_id).delete()
    db.delete(monitor)
    db.commit()
    return {"ok": True}

@router.get("/{monitor_id}/changes")
def get_changes(monitor_id: int, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    monitor = db.query(Monitor).filter(Monitor.id == monitor_id, Monitor.user_id == user_id).first()
    if not monitor:
        raise HTTPException(status_code=404)
    changes = db.query(Change).filter(Change.monitor_id == monitor_id).order_by(Change.detected_at.desc()).limit(50).all()
    return [_change_dict(c) for c in changes]

@router.get("/changes/recent")
def get_recent_changes(user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    """Get recent changes across all user monitors for notification polling"""
    changes = db.query(Change).join(Monitor).filter(
        Monitor.user_id == user_id
    ).order_by(Change.detected_at.desc()).limit(20).all()
    return [{"id": c.id, "monitor_id": c.monitor_id, "monitor_name": c.monitor.name, "monitor_url": c.monitor.url, "ai_summary": c.ai_summary, "detected_at": c.detected_at.isoformat() if c.detected_at else None} for c in changes]

def _monitor_dict(m: Monitor) -> dict:
    latest_change = None
    if m.changes:
        latest = sorted(m.changes, key=lambda c: c.detected_at or "", reverse=True)
        if latest:
            c = latest[0]
            latest_change = {"id": c.id, "ai_summary": c.ai_summary, "detected_at": c.detected_at.isoformat() if c.detected_at else None}
    return {
        "id": m.id, "url": m.url, "name": m.name, "selector": m.selector,
        "frequency": m.frequency,
        "last_checked_at": m.last_checked_at.isoformat() if m.last_checked_at else None,
        "last_changed_at": m.last_changed_at.isoformat() if m.last_changed_at else None,
        "is_active": m.is_active,
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "latest_change": latest_change
    }

def _change_dict(c: Change) -> dict:
    return {
        "id": c.id,
        "added_lines": c.added_lines,
        "removed_lines": c.removed_lines,
        "changed_sections": c.changed_sections,
        "ai_summary": c.ai_summary,
        "detected_at": c.detected_at.isoformat() if c.detected_at else None
    }
