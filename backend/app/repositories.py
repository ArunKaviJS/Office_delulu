"""MongoDB connection and collection repositories."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalize naive datetimes (e.g. from mongomock) to UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class SecretSantaRepository:
    """Data access layer over MongoDB collections."""

    def __init__(self, db: Database[Any]) -> None:
        self.db = db
        self.campaigns = db["campaigns"]
        self.participants = db["participants"]
        self.email_logs = db["email_logs"]
        self.admin_auth = db["admin_auth"]

    def ensure_indexes(self) -> None:
        self.campaigns.create_index([("created_at", DESCENDING)])
        self.participants.create_index([("campaign_id", ASCENDING)])
        self.participants.create_index([("token_hash", ASCENDING)], unique=True, sparse=True)
        self.email_logs.create_index([("campaign_id", ASCENDING), ("created_at", DESCENDING)])
        self.admin_auth.create_index([("kind", ASCENDING), ("key", ASCENDING)], unique=True)

    # --- Campaigns ---
    def create_campaign(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        self.campaigns.insert_one(doc)
        return doc

    def get_campaign(self, campaign_id: str) -> Optional[Dict[str, Any]]:
        return self.campaigns.find_one({"_id": campaign_id})

    def get_campaign_by_final_token_hash(self, token_hash: str) -> Optional[Dict[str, Any]]:
        return self.campaigns.find_one({"senior_qa.token_hash": token_hash})

    def list_campaigns(self) -> List[Dict[str, Any]]:
        return list(self.campaigns.find({}).sort("created_at", DESCENDING))

    def update_campaign(self, campaign_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        updates["updated_at"] = utcnow()
        self.campaigns.update_one({"_id": campaign_id}, {"$set": updates})
        return self.get_campaign(campaign_id)

    def delete_campaign(self, campaign_id: str) -> None:
        self.participants.delete_many({"campaign_id": campaign_id})
        self.email_logs.delete_many({"campaign_id": campaign_id})
        self.campaigns.delete_one({"_id": campaign_id})

    # --- Participants ---
    def create_participant(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        self.participants.insert_one(doc)
        return doc

    def get_participant(self, participant_id: str) -> Optional[Dict[str, Any]]:
        return self.participants.find_one({"_id": participant_id})

    def get_participant_by_token_hash(self, token_hash: str) -> Optional[Dict[str, Any]]:
        return self.participants.find_one({"token_hash": token_hash})

    def list_participants(self, campaign_id: str) -> List[Dict[str, Any]]:
        return list(self.participants.find({"campaign_id": campaign_id}).sort("created_at", ASCENDING))

    def update_participant(
        self, participant_id: str, updates: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        updates["updated_at"] = utcnow()
        self.participants.update_one({"_id": participant_id}, {"$set": updates})
        return self.get_participant(participant_id)

    def delete_participant(self, participant_id: str) -> int:
        res = self.participants.delete_one({"_id": participant_id})
        return res.deleted_count

    # --- Email Logs ---
    def insert_email_log(self, doc: Dict[str, Any]) -> Dict[str, Any]:
        self.email_logs.insert_one(doc)
        return doc

    def list_email_logs(self, campaign_id: str, limit: int = 200) -> List[Dict[str, Any]]:
        return list(
            self.email_logs.find({"campaign_id": campaign_id})
            .sort("created_at", DESCENDING)
            .limit(limit)
        )

    def has_sent_email(self, campaign_id: str, recipient_type: str, recipient_ref: str) -> bool:
        doc = self.email_logs.find_one(
            {
                "campaign_id": campaign_id,
                "recipient_type": recipient_type,
                "recipient_ref": recipient_ref,
                "status": {"$in": ["sent", "resent"]},
            }
        )
        return doc is not None

    # --- Admin Auth / OAuth Cache / Sessions ---
    def upsert_auth_record(self, kind: str, key: str, payload: Dict[str, Any]) -> None:
        self.admin_auth.update_one(
            {"kind": kind, "key": key},
            {"$set": {**payload, "kind": kind, "key": key, "updated_at": utcnow()}},
            upsert=True,
        )

    def get_auth_record(self, kind: str, key: str) -> Optional[Dict[str, Any]]:
        return self.admin_auth.find_one({"kind": kind, "key": key})

    def delete_auth_record(self, kind: str, key: str) -> None:
        self.admin_auth.delete_one({"kind": kind, "key": key})


def build_mongo_client(uri: str) -> MongoClient[Any]:
    """Create a MongoClient with sensible server selection timeouts."""
    return MongoClient(uri, serverSelectionTimeoutMS=5000, tz_aware=True)
