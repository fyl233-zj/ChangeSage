from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from database import get_db
from models import User
from auth import hash_password, verify_password, create_token, get_current_user_id

router = APIRouter()

class RegisterRequest(BaseModel):
    email: str
    password: str

class LoginRequest(BaseModel):
    email: str
    password: str

class ApiKeyRequest(BaseModel):
    api_key: str

class TokenResponse(BaseModel):
    token: str
    user: dict

@router.post("/register", response_model=TokenResponse)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == req.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password too short")
    user = User(email=req.email, password_hash=hash_password(req.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenResponse(token=create_token(user.id), user=_user_dict(user))

@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return TokenResponse(token=create_token(user.id), user=_user_dict(user))

@router.get("/me")
def me(user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return _user_dict(user)

@router.get("/apikey")
def get_api_key(user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    return {"has_key": bool(user.deepseek_api_key), "key_preview": (user.deepseek_api_key[:8] + "..." + user.deepseek_api_key[-4:]) if user.deepseek_api_key else None}

@router.put("/apikey")
def set_api_key(req: ApiKeyRequest, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    user.deepseek_api_key = req.api_key
    db.commit()
    return {"ok": True}

@router.get("/health")
def health():
    return {"status": "ok", "version": "1.0"}

def _user_dict(u: User) -> dict:
    return {"id": u.id, "email": u.email, "plan": u.plan, "monitors_used": u.monitors_used, "ai_summaries_used": u.ai_summaries_used, "has_api_key": bool(u.deepseek_api_key)}
