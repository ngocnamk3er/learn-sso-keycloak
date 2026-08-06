from enum import Enum

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user

app = FastAPI(title="Calculator API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Operation(str, Enum):
    add = "add"
    subtract = "subtract"
    multiply = "multiply"
    divide = "divide"


class CalculateRequest(BaseModel):
    a: float
    b: float
    operation: Operation


class CalculateResponse(BaseModel):
    result: float
    computed_by: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/calculate", response_model=CalculateResponse)
def calculate(req: CalculateRequest, user: CurrentUser = Depends(get_current_user)):
    if req.operation == Operation.add:
        result = req.a + req.b
    elif req.operation == Operation.subtract:
        result = req.a - req.b
    elif req.operation == Operation.multiply:
        result = req.a * req.b
    else:
        if req.b == 0:
            raise HTTPException(status_code=400, detail="Division by zero")
        result = req.a / req.b

    return CalculateResponse(result=result, computed_by=user.username)
