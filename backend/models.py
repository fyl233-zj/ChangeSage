from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from database import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    plan = Column(String, default="free")  # free | pro | business
    monitors_used = Column(Integer, default=0)
    ai_summaries_used = Column(Integer, default=0)
    deepseek_api_key = Column(String, nullable=True)
    stripe_customer_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    monitors = relationship("Monitor", back_populates="user", cascade="all, delete-orphan")

class Monitor(Base):
    __tablename__ = "monitors"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    url = Column(String, nullable=False)
    name = Column(String, nullable=False)
    selector = Column(String, nullable=True)
    frequency = Column(Integer, default=3600)  # seconds
    last_checked_at = Column(DateTime, nullable=True)
    last_changed_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    user = relationship("User", back_populates="monitors")
    snapshots = relationship("PageSnapshot", back_populates="monitor", cascade="all, delete-orphan")
    changes = relationship("Change", back_populates="monitor", cascade="all, delete-orphan")

class PageSnapshot(Base):
    __tablename__ = "page_snapshots"
    id = Column(Integer, primary_key=True, index=True)
    monitor_id = Column(Integer, ForeignKey("monitors.id"), nullable=False)
    html = Column(Text, nullable=True)
    text = Column(Text, nullable=True)
    fetched_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    status_code = Column(Integer, nullable=True)
    monitor = relationship("Monitor", back_populates="snapshots")

class Change(Base):
    __tablename__ = "changes"
    id = Column(Integer, primary_key=True, index=True)
    monitor_id = Column(Integer, ForeignKey("monitors.id"), nullable=False)
    old_snapshot_id = Column(Integer, ForeignKey("page_snapshots.id"), nullable=True)
    new_snapshot_id = Column(Integer, ForeignKey("page_snapshots.id"), nullable=True)
    added_lines = Column(Text, nullable=True)
    removed_lines = Column(Text, nullable=True)
    changed_sections = Column(Text, nullable=True)
    ai_summary = Column(Text, nullable=True)
    detected_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    monitor = relationship("Monitor", back_populates="changes")
