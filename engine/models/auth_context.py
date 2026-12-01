from dataclasses import dataclass
from typing import Optional


class ExecutionAuthError(Exception):
    status_code: int = 403

    def __init__(self, message: str, status_code: Optional[int] = None):
        super().__init__(message)
        if status_code is not None:
            self.status_code = status_code


class MissingAuthContextError(ExecutionAuthError):
    status_code: int = 401


class UnauthorizedExecutionError(ExecutionAuthError):
    status_code: int = 403


class WorkflowNotFoundError(ExecutionAuthError):
    status_code: int = 404


@dataclass(frozen=True)
class ExecutionAuthContext:
    user_id: str
    workflow_id: str
    email: Optional[str] = None
    role: str = "user"


@dataclass(frozen=True)
class WorkflowRecord:
    id: str
    owner_id: str
    name: str = ""