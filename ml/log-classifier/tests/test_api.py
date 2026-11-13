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

    def test_health_endpoint(self):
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
        response = self.client.post("/predict", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["classification"], "ERROR")
        self.assertTrue(data["isError"])
        self.assertGreaterEqual(data["confidence"], 0.5)
        self.assertEqual(data["modelName"], "log-classifier")
        self.assertEqual(data["modelVersion"], "1.0.0")

    def test_predict_single_non_error(self):
        payload = {"message": "User successfully logged in with session id 12345"}
        response = self.client.post("/predict", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("classification", data)
        self.assertIn("confidence", data)

    def test_predict_empty_message(self):
        response = self.client.post("/predict", json={"message": "   "})
        self.assertEqual(response.status_code, 400)
        self.assertIn("Message cannot be empty", response.json()["detail"])

    def test_predict_oversized_message_rejected(self):
        payload = {"message": "a" * 4097}
        response = self.client.post("/predict", json=payload)
        self.assertEqual(response.status_code, 422)

    def test_internal_token_auth(self):
        # Set secret temporarily
        api.INTERNAL_SECRET = "supersecrettoken"
        try:
            # Without token -> 401
            resp = self.client.post(
                "/predict",
                json={"message": "Database error"},
            )
            self.assertEqual(resp.status_code, 401)

            # With wrong token -> 401
            resp = self.client.post(
                "/predict",
                json={"message": "Database error"},
                headers={"X-Internal-Token": "wrong"},
            )
            self.assertEqual(resp.status_code, 401)

            # With valid token -> 200
            resp = self.client.post(
                "/predict",
                json={"message": "Database error"},
                headers={"X-Internal-Token": "supersecrettoken"},
            )
            self.assertEqual(resp.status_code, 200)
        finally:
            api.INTERNAL_SECRET = ""

if __name__ == "__main__":
    unittest.main()
