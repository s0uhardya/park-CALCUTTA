from flask import Flask, jsonify, send_from_directory, request, session
from werkzeug.security import generate_password_hash, check_password_hash
import mysql.connector
from dotenv import load_dotenv
from pathlib import Path
import os
import re

PROJECT_FOLDER = Path(__file__).resolve().parent
load_dotenv(PROJECT_FOLDER / ".env")

app = Flask(__name__, static_folder=None)

# Flask session configuration
app.secret_key = os.getenv("SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("SECRET_KEY is missing from .env")

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=False,
    MAX_CONTENT_LENGTH=16384
)


# Protect authentication requests
@app.before_request
def protect_requests():
    allowed_origins = [
        "http://127.0.0.1:5001",
        "https://park-calcutta-production.up.railway.app"
    ]

    if request.method == "POST":
        if request.headers.get("Origin") not in allowed_origins:
            return jsonify({
                "status": "error",
                "message": "Invalid request origin."
            }), 403

# MySQL database connection
def get_db():
    return mysql.connector.connect(
        host=os.getenv("DB_HOST"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER"),
        password=os.getenv("DB_PASSWORD"),
        database=os.getenv("DB_NAME")
    )


# HTML frontend
@app.route("/")
def home():
    return send_from_directory(PROJECT_FOLDER, "index.html")


# CSS stylesheet
@app.route("/style.css")
def stylesheet():
    return send_from_directory(PROJECT_FOLDER, "style.css")


# JavaScript
@app.route("/script.js")
def javascript():
    return send_from_directory(PROJECT_FOLDER, "script.js")


# Flask backend status
@app.route("/api/status")
def status():
    return jsonify({
        "status": "success",
        "message": "park-CALCUTTA backend is running!"
    })


# MySQL database status
@app.route("/api/db-status")
def db_status():
    connection = None

    try:
        connection = get_db()

        return jsonify({
            "status": "success",
            "message": "MySQL database connected successfully!"
        })

    except mysql.connector.Error:
        app.logger.exception("Database connection failed")

        return jsonify({
            "status": "error",
            "message": "MySQL database connection failed."
        }), 500

    finally:
        if connection is not None:
            connection.close()


# User registration
@app.route("/api/register", methods=["POST"])
def register():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Invalid registration data."
        }), 400

    fields = ["full_name", "email", "phone", "password"]

    if not all(isinstance(data.get(f), str) for f in fields):
        return jsonify({
            "status": "error",
            "message": "All fields are required."
        }), 400

    full_name = data["full_name"].strip()
    email = data["email"].strip().lower()
    phone = data["phone"].strip()
    password = data["password"]

    if not full_name or len(full_name) > 100:
        return jsonify({
            "status": "error",
            "message": "Enter a valid full name."
        }), 400

    if len(email) > 100 or not re.fullmatch(
        r"[^@\s]+@[^@\s]+\.[^@\s]+", email
    ):
        return jsonify({
            "status": "error",
            "message": "Enter a valid email address."
        }), 400

    if not re.fullmatch(r"[0-9]{10}", phone):
        return jsonify({
            "status": "error",
            "message": "Enter a valid 10-digit phone number."
        }), 400

    if not 15 <= len(password) <= 128:
        return jsonify({
            "status": "error",
            "message": "Password must contain 15 to 128 characters."
        }), 400

    password_hash = generate_password_hash(password)

    connection = None
    cursor = None

    try:
        connection = get_db()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            INSERT INTO users
            (full_name, email, phone, password_hash)
            VALUES (%s, %s, %s, %s)
        """, (full_name, email, phone, password_hash))

        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Account created successfully!"
        }), 201

    except mysql.connector.IntegrityError as error:

        if connection is not None:
            connection.rollback()

        if error.errno == 1062:
            return jsonify({
                "status": "error",
                "message": "Account details already registered."
            }), 409

        app.logger.exception("Registration failed")

        return jsonify({
            "status": "error",
            "message": "Unable to create account."
        }), 500

    except mysql.connector.Error:

        if connection is not None:
            connection.rollback()

        app.logger.exception("Registration failed")

        return jsonify({
            "status": "error",
            "message": "Unable to create account."
        }), 500

    finally:
        if cursor is not None:
            cursor.close()

        if connection is not None:
            connection.close()


# User login
@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Invalid login data."
        }), 400

    if not isinstance(data.get("email"), str) or \
       not isinstance(data.get("password"), str):
        return jsonify({
            "status": "error",
            "message": "Email and password are required."
        }), 400

    email = data["email"].strip().lower()
    password = data["password"]

    if not email or not password or len(password) > 128:
        return jsonify({
            "status": "error",
            "message": "Invalid email or password."
        }), 400

    connection = None
    cursor = None

    try:
        connection = get_db()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT user_id, full_name, email, password_hash
            FROM users
            WHERE email = %s
        """, (email,))

        user = cursor.fetchone()

        if not user or not check_password_hash(
            user["password_hash"], password
        ):
            return jsonify({
                "status": "error",
                "message": "Invalid email or password."
            }), 401

        session.clear()
        session["user_id"] = user["user_id"]

        return jsonify({
            "status": "success",
            "message": "Login successful!",
            "user": {
                "user_id": user["user_id"],
                "name": user["full_name"],
                "email": user["email"]
            }
        })

    except mysql.connector.Error:
        app.logger.exception("Login failed")

        return jsonify({
            "status": "error",
            "message": "Unable to log in."
        }), 500

    finally:
        if cursor is not None:
            cursor.close()

        if connection is not None:
            connection.close()


# User logout
@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({
        "status": "success",
        "message": "Logged out successfully!"
    })


# Check current logged-in user
@app.route("/api/me")
def current_user():

    if "user_id" not in session:
        return jsonify({
            "status": "success",
            "logged_in": False
        })

    connection = None
    cursor = None

    try:
        connection = get_db()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT user_id, full_name, email
            FROM users
            WHERE user_id = %s
        """, (session["user_id"],))

        user = cursor.fetchone()

        if not user:
            session.clear()

            return jsonify({
                "status": "success",
                "logged_in": False
            })

        return jsonify({
            "status": "success",
            "logged_in": True,
            "user": {
                "user_id": user["user_id"],
                "name": user["full_name"],
                "email": user["email"]
            }
        })

    except mysql.connector.Error:
        app.logger.exception("Session lookup failed")

        return jsonify({
            "status": "error",
            "message": "Unable to retrieve user."
        }), 500

    finally:
        if cursor is not None:
            cursor.close()

        if connection is not None:
            connection.close()


# Retrieve sample parking records
@app.route("/api/test/parking-lots")
def parking_lots():

    connection = None
    cursor = None

    try:
        connection = get_db()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT * FROM parking_lots
            WHERE kmc_verified = FALSE
            AND parking_name IN
            ('Test Parking 1', 'Test Parking 2')
        """)

        parking_data = cursor.fetchall()

        return jsonify({
            "status": "success",
            "test_data": True,
            "total_parking_lots": len(parking_data),
            "parking_lots": parking_data
        })

    except mysql.connector.Error:
        app.logger.exception("Parking data retrieval failed")

        return jsonify({
            "status": "error",
            "message": "Unable to retrieve parking data."
        }), 500

    finally:
        if cursor is not None:
            cursor.close()

        if connection is not None:
            connection.close()


# Start Flask server
from datetime import datetime, timezone, timedelta
from decimal import Decimal, ROUND_HALF_UP
from contextlib import contextmanager

IST = timezone(timedelta(hours=5, minutes=30))

TEST_FILTER = """
    kmc_verified = FALSE
    AND parking_name IN ('Test Parking 1', 'Test Parking 2')
"""


def booking_error(message, status=400):
    return jsonify({
        "status": "error",
        "message": message
    }), status


@contextmanager
def booking_db():
    connection = get_db()
    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)
        yield connection, cursor
    finally:
        connection.rollback()
        if cursor is not None:
            cursor.close()
        connection.close()


def parking_window(data):
    start = datetime.strptime(
        data["start_time"], "%Y-%m-%dT%H:%M"
    )

    end = datetime.strptime(
        data["end_time"], "%Y-%m-%dT%H:%M"
    )

    now = datetime.now(IST).replace(tzinfo=None)

    if start <= now or end <= start:
        raise ValueError("Invalid parking time.")

    if end - start > timedelta(days=1):
        raise ValueError("Maximum booking duration is 24 hours.")

    return start, end


def occupied_slots(cursor, parking_id, start, end):
    cursor.execute("""
        SELECT slot_number
        FROM bookings
        WHERE parking_id = %s
        AND booking_status IN ('Confirmed', 'Pending')
        AND start_time < %s
        AND end_time > %s
    """, (parking_id, end, start))

    return {
        row["slot_number"]
        for row in cursor.fetchall()
    }


def calculate_amount(rate, start, end):
    hours = Decimal(str(
        (end - start).total_seconds()
    )) / Decimal("3600")

    return (Decimal(str(rate)) * hours).quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP
    )


# Search parking availability

@app.route("/api/availability")
def parking_availability():

    if "user_id" not in session:
        return booking_error("Please sign in.", 401)

    try:
        start, end = parking_window(request.args)

        destination = request.args.get(
            "destination", ""
        ).strip().lower()

        with booking_db() as (connection, cursor):

            cursor.execute("""
                SELECT parking_id, parking_name,
                       area, address, total_slots,
                       hourly_rate
                FROM parking_lots
                WHERE
            """ + TEST_FILTER)

            lots = cursor.fetchall()
            results = []

            for lot in lots:

                location = (
                    lot["parking_name"] + " " +
                    lot["area"] + " " +
                    lot["address"]
                ).lower()

                if destination not in location:
                    continue

                if request.args.get("type") == "free":
                    if lot["hourly_rate"] != 0:
                        continue

                used = occupied_slots(
                    cursor,
                    lot["parking_id"],
                    start,
                    end
                )

                lot["available_slots"] = sum(
                    slot not in used
                    for slot in range(
                        1, lot["total_slots"] + 1
                    )
                )

                lot["total_amount"] = str(
                    calculate_amount(
                        lot["hourly_rate"], start, end
                    )
                )

                results.append(lot)

            return jsonify({
                "status": "success",
                "test_data": True,
                "parking_lots": results
            })

    except (ValueError, KeyError, TypeError):
        return booking_error("Invalid parking details.")

    except mysql.connector.Error:
        app.logger.exception("Availability check failed")
        return booking_error("Database error.", 500)


# Create permanent test booking

@app.route("/api/bookings", methods=["POST"])
def create_booking():

    if "user_id" not in session:
        return booking_error("Please sign in.", 401)

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return booking_error("Invalid booking details.")

    try:
        parking_id = int(data["parking_id"])

        vehicle_number = data["vehicle_number"].strip().upper()
        vehicle_type = data["vehicle_type"]

        start, end = parking_window(data)

        if not re.fullmatch(
            r"[A-Z0-9]{4,20}", vehicle_number
        ):
            return booking_error("Invalid vehicle number.")

        if vehicle_type not in [
            "Two-wheeler", "Four-wheeler"
        ]:
            return booking_error("Invalid vehicle type.")

    except (ValueError, KeyError, TypeError, AttributeError):
        return booking_error("Invalid booking details.")

    try:
        with booking_db() as (connection, cursor):

            connection.start_transaction(
                isolation_level="READ COMMITTED"
            )

            # Lock parking record to prevent concurrent
            # reservations from allocating the same slot.

            cursor.execute("""
                SELECT parking_id, total_slots, hourly_rate
                FROM parking_lots
                WHERE parking_id = %s AND
            """ + TEST_FILTER + " FOR UPDATE",
                (parking_id,)
            )

            lot = cursor.fetchone()

            if not lot:
                return booking_error(
                    "Test parking location not found.", 404
                )

            if start <= datetime.now(IST).replace(tzinfo=None):
                return booking_error("Parking start time has passed.")

            used = occupied_slots(
                cursor, parking_id, start, end
            )

            slot_number = next(
                (
                    slot for slot in range(
                        1, lot["total_slots"] + 1
                    )
                    if slot not in used
                ),
                None
            )

            if slot_number is None:
                return booking_error(
                    "No parking slots available.", 409
                )

            total_amount = calculate_amount(
                lot["hourly_rate"], start, end
            )

            cursor.execute("""
                INSERT INTO bookings
                (
                    user_id,
                    parking_id,
                    slot_number,
                    vehicle_number,
                    vehicle_type,
                    start_time,
                    end_time,
                    total_amount,
                    booking_status,
                    payment_status
                )
                VALUES
                (%s, %s, %s, %s, %s, %s, %s, %s,
                 'Confirmed', 'Test Only')
            """, (
                session["user_id"],
                parking_id,
                slot_number,
                vehicle_number,
                vehicle_type,
                start,
                end,
                total_amount
            ))

            booking_id = cursor.lastrowid

            connection.commit()

            return jsonify({
                "status": "success",
                "test_data": True,
                "message": "Test reservation successful!",
                "booking_id": booking_id,
                "slot_number": slot_number,
                "total_amount": str(total_amount)
            }), 201

    except mysql.connector.Error:
        app.logger.exception("Booking failed")
        return booking_error("Unable to create booking.", 500)


# Retrieve individual booking history

@app.route("/api/bookings", methods=["GET"])
def booking_history():

    if "user_id" not in session:
        return booking_error("Please sign in.", 401)

    try:
        with booking_db() as (connection, cursor):

            cursor.execute("""
                SELECT b.*, p.parking_name, p.area
                FROM bookings b
                JOIN parking_lots p
                ON b.parking_id = p.parking_id
                WHERE b.user_id = %s
                AND b.payment_status = 'Test Only'
                ORDER BY b.booked_at DESC
            """, (session["user_id"],))

            bookings = cursor.fetchall()

            for booking in bookings:
                for field in ("start_time", "end_time"):
                    booking[field] = booking[field].isoformat()

            return jsonify({
                "status": "success",
                "test_data": True,
                "bookings": bookings
            })

    except mysql.connector.Error:
        app.logger.exception("Booking history failed")
        return booking_error("Unable to retrieve bookings.", 500)


# Cancel a test booking

@app.route("/api/bookings/<int:booking_id>/cancel",
           methods=["POST"])
def cancel_booking(booking_id):

    if "user_id" not in session:
        return booking_error("Please sign in.", 401)

    try:
        with booking_db() as (connection, cursor):

            cursor.execute("""
                UPDATE bookings
                SET booking_status = 'Cancelled'
                WHERE booking_id = %s
                AND user_id = %s
                AND booking_status = 'Confirmed'
                AND payment_status = 'Test Only'
                AND start_time > %s
            """, (
                booking_id,
                session["user_id"],
                datetime.now(IST).replace(tzinfo=None)
            ))

            if cursor.rowcount == 0:
                return booking_error(
                    "Booking cannot be cancelled.", 409
                )

            connection.commit()

            return jsonify({
                "status": "success",
                "message": "Test booking cancelled successfully."
            })

    except mysql.connector.Error:
        app.logger.exception("Cancellation failed")
        return booking_error("Unable to cancel booking.", 500)
# Start Flask server
if __name__ == "__main__":
    print("Running file:", __file__)
    print("Registered routes:", app.url_map)

    app.run(
        host="0.0.0.0",
        port=5001,
        debug=False
    )