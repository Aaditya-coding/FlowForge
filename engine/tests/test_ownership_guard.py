import unittest

from engine.executor.entrypoint import WorkflowExecutionEngine
from engine.guards.ownership_guard import InMemoryWorkflowRepository, OwnershipGuard
from engine.models.auth_context import (
    ExecutionAuthContext,
    MissingAuthContextError,
    UnauthorizedExecutionError,
    WorkflowNotFoundError,
    WorkflowRecord,
)


class TestOwnershipGuard(unittest.TestCase):
    def setUp(self):
        self.repo = InMemoryWorkflowRepository(
            {
                "wf-101": WorkflowRecord(id="wf-101", owner_id="user-alice", name="Daily Digest"),
                "wf-102": WorkflowRecord(id="wf-102", owner_id="user-bob", name="Invoice Sync"),
            }
        )
        self.guard = OwnershipGuard(self.repo)
        self.engine = WorkflowExecutionEngine(self.guard)

    def test_owner_can_execute_workflow(self):
        ctx = ExecutionAuthContext(user_id="user-alice", workflow_id="wf-101", email="alice@flowforge.dev")
        result = self.engine.execute(ctx, {"source": "manual"})

        self.assertEqual(result["status"], "authorized")
        self.assertEqual(result["workflow_id"], "wf-101")
        self.assertEqual(result["owner_id"], "user-alice")

    def test_non_owner_is_rejected(self):
        ctx = ExecutionAuthContext(user_id="user-bob", workflow_id="wf-101", email="bob@flowforge.dev")

        with self.assertRaises(UnauthorizedExecutionError) as err:
            self.engine.execute(ctx)

        self.assertEqual(err.exception.status_code, 403)

    def test_missing_auth_context_is_rejected(self):
        with self.assertRaises(MissingAuthContextError) as err:
            self.engine.execute(None)

        self.assertEqual(err.exception.status_code, 401)

    def test_empty_user_id_is_rejected(self):
        ctx = ExecutionAuthContext(user_id="   ", workflow_id="wf-101")

        with self.assertRaises(MissingAuthContextError) as err:
            self.engine.execute(ctx)

        self.assertEqual(err.exception.status_code, 401)

    def test_empty_workflow_id_is_rejected(self):
        ctx = ExecutionAuthContext(user_id="user-alice", workflow_id="")

        with self.assertRaises(MissingAuthContextError) as err:
            self.engine.execute(ctx)

        self.assertEqual(err.exception.status_code, 401)

    def test_unknown_workflow_raises_not_found(self):
        ctx = ExecutionAuthContext(user_id="user-alice", workflow_id="wf-999")

        with self.assertRaises(WorkflowNotFoundError) as err:
            self.engine.execute(ctx)

        self.assertEqual(err.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()