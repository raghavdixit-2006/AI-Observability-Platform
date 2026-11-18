import os
import unittest
from fastapi.testclient import TestClient

import sys
from pathlib import Path
SRC_PATH = Path(__file__).resolve().parent.parent / "src"
sys.path.insert(0, str(SRC_PATH))
import api
from api import app

class TestLogClassifierApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def setUp(self):
        # Default test secret for standard endpoint tests
        api.INTERNAL_SECRET = "test-internal-secret"

    def tearDown(self):
        api.INTERNAL_SECRET = ""

    def test_health_endpoint(self):
        # Health endpoint is public and does not require authentication
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["modelName"], "log-classifier")
        self.assertEqual(data["modelVersion"], "1.0.0")
        self.assertIn("ERROR", data["classes"])
        self.assertIn("NON_ERROR", data["classes"])

    def test_predict_single_error(self):
        payload = {"message": "Fatal error: database connection refused on port 5432"}
        response = self.client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Token": "test-internal-secret"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["classification"], "ERROR")
        self.assertTrue(data["isError"])
        self.assertGreaterEqual(data["confidence"], 0.5)
        self.assertEqual(data["modelName"], "log-classifier")
        self.assertEqual(data["modelVersion"], "1.0.0")

    def test_predict_single_non_error(self):
        payload = {"message": "User successfully logged in with session id 12345"}
        response = self.client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Token": "test-internal-secret"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("classification", data)
        self.assertIn("confidence", data)

    def test_predict_empty_message(self):
        response = self.client.post(
            "/predict",
            json={"message": "   "},
            headers={"X-Internal-Token": "test-internal-secret"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Message cannot be empty", response.json()["detail"])

    def test_predict_oversized_message_rejected(self):
        payload = {"message": "a" * 4097}
        response = self.client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Token": "test-internal-secret"},
        )
        self.assertEqual(response.status_code, 422)

    # --- SEC-01 Authentication Test Cases ---

    def test_auth_missing_configuration_fails_closed(self):
        """When ML_SERVICE_SECRET is unset/missing, requests must fail closed with 500."""
        api.INTERNAL_SECRET = ""
        resp = self.client.post(
            "/predict",
            json={"message": "Database query timeout"},
            headers={"X-Internal-Token": "some-token"},
        )
        self.assertEqual(resp.status_code, 500)
        self.assertIn("Service authentication misconfigured", resp.json()["detail"])

    def test_auth_blank_configuration_fails_closed(self):
        """When ML_SERVICE_SECRET is whitespace-only, requests must fail closed with 500."""
        api.INTERNAL_SECRET = "   ".strip()
        resp = self.client.post(
            "/predict",
            json={"message": "Database query timeout"},
            headers={"X-Internal-Token": "some-token"},
        )
        self.assertEqual(resp.status_code, 500)
        self.assertIn("Service authentication misconfigured", resp.json()["detail"])

    def test_auth_missing_header_rejected(self):
        """When X-Internal-Token header is missing, reject with 401."""
        api.INTERNAL_SECRET = "valid-secret-123"
        resp = self.client.post(
            "/predict",
            json={"message": "Database query timeout"},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertIn("Unauthorized: invalid or missing internal token", resp.json()["detail"])

    def test_auth_incorrect_token_rejected(self):
        """When X-Internal-Token header is incorrect, reject with 401."""
        api.INTERNAL_SECRET = "valid-secret-123"
        resp = self.client.post(
            "/predict",
            json={"message": "Database query timeout"},
            headers={"X-Internal-Token": "wrong-token-abc"},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertIn("Unauthorized: invalid or missing internal token", resp.json()["detail"])

    def test_auth_valid_token_accepted(self):
        """When valid token matches configured secret, request succeeds."""
        api.INTERNAL_SECRET = "valid-secret-123"
        resp = self.client.post(
            "/predict",
            json={"message": "Database query timeout"},
            headers={"X-Internal-Token": "valid-secret-123"},
        )
        self.assertEqual(resp.status_code, 200)

if __name__ == "__main__":
    unittest.main()
