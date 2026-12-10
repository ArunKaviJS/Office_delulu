"""Local developer CLI helpers for secret generation, admin password hashing, and dev Outlook login."""

from __future__ import annotations

import argparse
import getpass
import secrets

from cryptography.fernet import Fernet

from app.config import get_settings
from app.outlook_oauth import OutlookOAuthService
from app.repositories import SecretSantaRepository, build_mongo_client
from app.security import CryptoBox, hash_password


def cmd_generate_secrets() -> None:
    print("# Paste these generated values into your local .env or hosting dashboard:")
    print(f"ADMIN_SESSION_SECRET={secrets.token_urlsafe(48)}")
    print(f"TOKEN_HASH_SECRET={secrets.token_urlsafe(48)}")
    print(f"TOKEN_ENCRYPTION_KEY={Fernet.generate_key().decode('ascii')}")


def cmd_hash_password() -> None:
    pwd = getpass.getpass("Enter new admin password (min 8 chars): ")
    confirm = getpass.getpass("Confirm admin password: ")
    if pwd != confirm:
        raise SystemExit("Passwords do not match.")
    hashed = hash_password(pwd)
    print("\n# Paste this line into your local .env or hosting dashboard:")
    print(f"ADMIN_PASSWORD_HASH={hashed}")


def cmd_outlook_device_login() -> None:
    settings = get_settings()
    if not settings.mongodb_uri:
        raise SystemExit("MONGODB_URI / MONGO_URI must be set in .env.")
    client = build_mongo_client(settings.mongodb_uri)
    try:
        repo = SecretSantaRepository(client[settings.mongodb_database])
        repo.ensure_indexes()
        crypto = CryptoBox(
            token_hash_secret=settings.token_hash_secret,
            encryption_key=settings.token_encryption_key,
            session_secret=settings.admin_session_secret,
            is_production=settings.is_production,
        )
        outlook = OutlookOAuthService(settings=settings, repo=repo, crypto=crypto)
        profile = outlook.run_device_code_login(lambda msg: print(f"\n{msg}\n"))
        print(f"Connected Outlook account: {profile.get('account_email') or 'authenticated'}")
    finally:
        client.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Office Christmas Mystery Admin CLI")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("generate-secrets", help="Generate random session, hash, and Fernet keys")
    sub.add_parser("hash-password", help="Create an ADMIN_PASSWORD_HASH interactively")
    sub.add_parser(
        "outlook-device-login",
        help="Optional local dev helper to authenticate Outlook via Microsoft device code flow",
    )

    args = parser.parse_args()
    if args.command == "generate-secrets":
        cmd_generate_secrets()
    elif args.command == "hash-password":
        cmd_hash_password()
    elif args.command == "outlook-device-login":
        cmd_outlook_device_login()


if __name__ == "__main__":
    main()
