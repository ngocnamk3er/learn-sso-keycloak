import sqlite3
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user

DB_PATH = Path(__file__).parent / "scores.db"

app = FastAPI(title="Snake Game API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                score INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )


init_db()


class ScoreSubmission(BaseModel):
    score: int


class ScoreEntry(BaseModel):
    username: str
    score: int
    created_at: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/scores/leaderboard", response_model=list[ScoreEntry])
def leaderboard():
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT username, score, created_at FROM scores ORDER BY score DESC LIMIT 10"
        ).fetchall()
        return [ScoreEntry(**dict(row)) for row in rows]


@app.post("/scores", response_model=ScoreEntry)
def submit_score(body: ScoreSubmission, user: CurrentUser = Depends(get_current_user)):
    with sqlite3.connect(DB_PATH) as conn:
        cursor = conn.execute(
            "INSERT INTO scores (username, score) VALUES (?, ?)",
            (user.username, body.score),
        )
        conn.commit()
        row = conn.execute(
            "SELECT username, score, created_at FROM scores WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        return ScoreEntry(username=row[0], score=row[1], created_at=row[2])


@app.get("/scores/me", response_model=list[ScoreEntry])
def my_scores(user: CurrentUser = Depends(get_current_user)):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT username, score, created_at FROM scores WHERE username = ? ORDER BY score DESC",
            (user.username,),
        ).fetchall()
        return [ScoreEntry(**dict(row)) for row in rows]
