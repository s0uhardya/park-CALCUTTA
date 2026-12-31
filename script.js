// park-CALCUTTA JavaScript

const $ = id => document.getElementById(id);

let user = null;
let search = null;
let parkingLots = [];
let bookings = [];
let parkingBusy = false;


// ==========================================
// Flask API Connection
// ==========================================

async function api(url, method = "GET", body = null) {

    const options = {
        method: method,
        credentials: "same-origin"
    };

    if (body !== null) {

        options.headers = {
            "Content-Type": "application/json"
        };

        options.body = JSON.stringify(body);

    }

    const response = await fetch(url, options);

    const data = await response.json();

    if (!response.ok || data.status !== "success") {

        throw new Error(
            data.message || "Server connection failed."
        );

    }

    return data;

}


// ==========================================
// Date and Time
// ==========================================

function dateToday() {

    const parts = new Intl.DateTimeFormat("en-CA", {

        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"

    }).formatToParts(new Date());

    const getPart = type => {

        return parts.find(part => part.type === type).value;

    };

    return getPart("year") + "-" +
           getPart("month") + "-" +
           getPart("day");

}


$("parkingDate").min = dateToday();

$("parkingDate").value = dateToday();


// ==========================================
// Sign-in and Registration Dialog
// ==========================================

function openSignIn() {

    showLoginForm();

    if (!$("signInDialog").open) {

        $("signInDialog").showModal();

    }

}


function showLoginForm() {

    $("signInForm").hidden = false;

    $("registerForm").hidden = true;

    $("authMessage").textContent = "";

}


function showRegistrationForm() {

    $("signInForm").hidden = true;

    $("registerForm").hidden = false;

    $("authMessage").textContent = "";

}


$("openSignIn").addEventListener(
    "click",
    openSignIn
);


$("showRegister").addEventListener(
    "click",
    showRegistrationForm
);


$("showLogin").addEventListener(
    "click",
    showLoginForm
);


$("closeDialog").addEventListener("click", () => {

    $("signInDialog").close();

});


// ==========================================
// User Registration
// ==========================================

$("registerForm").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const fullName =
            $("registerName").value.trim();

        const email =
            $("registerEmail").value.trim();

        const phone =
            $("registerPhone").value.trim();

        const password =
            $("registerPassword").value;

        const confirmPassword =
            $("confirmPassword").value;


        if (password !== confirmPassword) {

            $("authMessage").textContent =
                "Passwords do not match.";

            return;

        }


        if (!/^[0-9]{10}$/.test(phone)) {

            $("authMessage").textContent =
                "Enter a valid 10-digit phone number.";

            return;

        }


        const button = event.currentTarget.querySelector(
            'button[type="submit"]'
        );

        button.disabled = true;

        $("authMessage").textContent =
            "Creating your account...";


        try {

            await api("/api/register", "POST", {

                full_name: fullName,
                email: email,
                phone: phone,
                password: password

            });

            $("registerForm").reset();

            showLoginForm();

            $("loginEmail").value = email;

            $("authMessage").textContent =
                "Account created successfully. Please sign in.";

        }

        catch (error) {

            $("authMessage").textContent =
                error.message;

        }

        finally {

            button.disabled = false;

        }

    }
);


// ==========================================
// User Login
// ==========================================

$("signInForm").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const email =
            $("loginEmail").value.trim();

        const password =
            $("loginPassword").value;

        const button = event.currentTarget.querySelector(
            'button[type="submit"]'
        );

        button.disabled = true;

        $("authMessage").textContent =
            "Signing in...";


        try {

            const data = await api(
                "/api/login",
                "POST",
                {

                    email: email,
                    password: password

                }
            );

            user = data.user;

            updateAccount();

            $("signInForm").reset();

            $("signInDialog").close();

            await loadBookings();

        }

        catch (error) {

            $("authMessage").textContent =
                error.message;

            if ($("signInDialog").open === false) {

                alert(error.message);

            }

        }

        finally {

            button.disabled = false;

        }

    }
);


// ==========================================
// Update Account Information
// ==========================================

function updateAccount() {

    $("accountButton").textContent =
        user ? "Sign out" : "Sign in";


    $("accountNotice").querySelector("p").textContent =

        user

        ? "Signed in as " + user.name

        : "Sign in or create an account to reserve parking.";


    $("openSignIn").hidden = Boolean(user);

}


// ==========================================
// Sign Out
// ==========================================

$("accountButton").addEventListener(
    "click",
    async () => {

        if (!user) {

            openSignIn();

            return;

        }

        if (parkingBusy) return;

        try {

            await api("/api/logout", "POST", {});

            user = null;

            search = null;

            parkingLots = [];

            bookings = [];

            $("results").hidden = true;

            updateAccount();

            renderBookings();

        }

        catch (error) {

            alert(error.message);

        }

    }
);


// ==========================================
// Check Existing Login Session
// ==========================================

async function checkSession() {

    try {

        const data = await api("/api/me");

        if (data.logged_in) {

            user = data.user;

        }

        else {

            user = null;

        }

        updateAccount();

        if (user) {

            await loadBookings();

        }

    }

    catch (error) {

        console.error(error);

        $("searchError").textContent =
            "Unable to check your account connection.";

    }

}


// ==========================================
// Search Parking
// ==========================================

$("parkingForm").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        if (parkingBusy) return;

        $("searchError").textContent = "";

        if (!user) {

            openSignIn();

            return;

        }


        const destination =
            $("destination").value.trim();

        const date =
            $("parkingDate").value;

        const start =
            $("startTime").value;

        const end =
            $("endTime").value;

        const selectedVehicle =
            document.querySelector(
                'input[name="vehicle"]:checked'
            );


        if (!destination || !date ||
            !start || !end || !selectedVehicle) {

            $("searchError").textContent =
                "Please complete all parking details.";

            return;

        }


        if (end <= start) {

            $("searchError").textContent =
                "Ending time must be after starting time.";

            return;

        }


        const startDateTime =
            date + "T" + start;

        const endDateTime =
            date + "T" + end;


        if (
            new Date(startDateTime + "+05:30") <= new Date()
        ) {

            $("searchError").textContent =
                "Choose a future parking time.";

            return;

        }


        search = {

            destination: destination,

            date: date,

            start: start,

            end: end,

            start_time: startDateTime,

            end_time: endDateTime,

            vehicle: selectedVehicle.value,

            type: $("parkingType").value

        };


        const button = event.currentTarget.querySelector(
            'button[type="submit"]'
        );

        button.disabled = true;

        parkingBusy = true;

        $("results").hidden = true;


        try {

            await refreshAvailability();

            $("results").scrollIntoView({

                behavior: "smooth"

            });

        }

        catch (error) {

            $("searchError").textContent =
                error.message;

        }

        finally {

            parkingBusy = false;

            button.disabled = false;

        }

    }
);


// ==========================================
// Retrieve Parking Availability from MySQL
// ==========================================

async function refreshAvailability() {

    if (!search || !user) return;

    const currentSearch = search;

    const currentUser = user;


    const parameters = new URLSearchParams({

        destination: search.destination,

        start_time: search.start_time,

        end_time: search.end_time,

        type: search.type

    });


    const data = await api(

        "/api/availability?" + parameters.toString()

    );


    if (
        currentSearch !== search ||
        currentUser !== user
    ) {

        return;

    }


    parkingLots = data.parking_lots;

    renderResults();

}


// ==========================================
// Display Parking Results
// ==========================================

function renderResults() {

    if (!search || !user) return;

    $("results").hidden = false;


    $("resultsTitle").textContent =
        "Parking options in " + search.destination;


    $("resultsDescription").textContent =

        search.vehicle + " | " +

        search.date + " | " +

        search.start + " - " + search.end;


    $("resultsCount").textContent =

        parkingLots.length + " test results";


    $("parkingResults").replaceChildren();


    if (parkingLots.length === 0) {

        $("parkingResults").textContent =
            "No matching test parking locations found.";

        return;

    }


    for (const lot of parkingLots) {

        const card = document.createElement("article");

        card.className = "parking-card";


        card.innerHTML = `

            <div class="parking-card-top">

                <span class="parking-icon">P</span>

                <span class="status-pill"></span>

            </div>

            <h3></h3>

            <p class="parking-meta area"></p>

            <p class="parking-meta address"></p>

            <p class="parking-meta capacity"></p>

            <p class="parking-meta rate"></p>

            <p class="parking-meta">

                Fictional test data — not KMC verified

            </p>

            <div class="parking-card-bottom">

                <div>

                    <small>Total booking charges</small>

                    <strong class="price"></strong>

                </div>

                <button
                    class="button button-primary"
                    type="button">

                    Reserve &amp; Pay

                </button>

            </div>

        `;


        const available =
            Number(lot.available_slots);


        const amount =
            Number(lot.total_amount);


        card.querySelector("h3").textContent =
            lot.parking_name;


        card.querySelector(".area").textContent =
            "Area: " + lot.area;


        card.querySelector(".address").textContent =
            "Address: " + lot.address;


        card.querySelector(".capacity").textContent =
            "Available test slots: " + available;


        card.querySelector(".rate").textContent =
            "Hourly rate: ₹" +
            Number(lot.hourly_rate).toFixed(2);


        card.querySelector(".price").textContent =

            amount === 0

            ? "Free"

            : "₹" + amount.toFixed(2);


        card.querySelector(".status-pill").textContent =

            available > 0

            ? "Available"

            : "Fully booked";


        const button = card.querySelector("button");


        button.textContent =

            amount === 0

            ? "Reserve Parking"

            : "Reserve & Pay";


        button.disabled = available <= 0;


        button.addEventListener("click", () => {

            reserveParking(lot, button);

        });


        $("parkingResults").append(card);

    }

}


// ==========================================
// Vehicle Number and Google Pay Checkout
// ==========================================

function showBookingCheckout(lot, bookingSearch) {

    const amount = Number(lot.total_amount);


    if (!Number.isFinite(amount) || amount < 0) {

        alert("Unable to calculate booking charges.");

        return Promise.resolve(null);

    }


    return new Promise(resolve => {

        const dialog =
            document.createElement("dialog");


        dialog.setAttribute(
            "aria-label",
            "Parking booking checkout"
        );


        dialog.innerHTML = `

            <h2>Complete your booking</h2>

            <p class="checkout-location"></p>

            <p class="checkout-timing"></p>

            <p class="checkout-vehicle"></p>

            <form class="checkout-form">

                <label for="bookingVehicleNumber">

                    Vehicle registration number

                </label>

                <input
                    id="bookingVehicleNumber"
                    type="text"
                    placeholder="e.g. WB12AB1234"
                    minlength="4"
                    maxlength="20"
                    pattern="[A-Za-z0-9]{4,20}"
                    autocomplete="off"
                    required
                >

                <p>

                    Total advance payment

                </p>

                <h2 class="checkout-amount"></h2>

                <p>

                    Demonstration only.
                    No actual payment will be collected.

                </p>

                <button
                    type="button"
                    class="button button-primary full-width"
                    id="googlePayButton">

                    Open Google Pay ↗

                </button>

                <button
                    type="submit"
                    class="button button-primary full-width"
                    id="confirmBookingButton">

                    Confirm demo booking

                </button>

                <button
                    type="button"
                    class="button button-outline full-width"
                    id="cancelBookingButton">

                    Cancel

                </button>

            </form>

        `;


        dialog.querySelector(
            ".checkout-location"
        ).textContent =

            lot.parking_name + " | " + lot.area;


        dialog.querySelector(
            ".checkout-timing"
        ).textContent =

            bookingSearch.date + " | " +

            bookingSearch.start + " - " +

            bookingSearch.end;


        dialog.querySelector(
            ".checkout-vehicle"
        ).textContent =

            "Vehicle type: " + bookingSearch.vehicle;


        dialog.querySelector(
            ".checkout-amount"
        ).textContent =

            amount === 0

            ? "Free"

            : "₹" + amount.toFixed(2);


        document.body.appendChild(dialog);


        const form =
            dialog.querySelector(".checkout-form");

        const vehicleInput =
            dialog.querySelector("#bookingVehicleNumber");

        const googlePayButton =
            dialog.querySelector("#googlePayButton");

        const confirmButton =
            dialog.querySelector("#confirmBookingButton");

        const cancelButton =
            dialog.querySelector("#cancelBookingButton");


        let vehicleNumber = null;

        let paymentDemoOpened = false;


        if (amount === 0) {

            googlePayButton.hidden = true;

        }

        else {

            confirmButton.disabled = true;

        }


        // Convert registration number to uppercase

        vehicleInput.addEventListener("input", () => {

            vehicleInput.value =

                vehicleInput.value.toUpperCase()

                .replace(/\s+/g, "");

        });


        // Open official Google Pay page

        googlePayButton.addEventListener(
            "click",
            () => {

                if (!form.reportValidity()) {

                    return;

                }


                const isAndroid =
                    /Android/i.test(navigator.userAgent);


                const paymentURL =

                    isAndroid

                    ? "https://play.google.com/store/apps/details?id=com.google.android.apps.nbu.paisa.user"

                    : "https://pay.google.com/intl/en_in/about/";


                window.open(

                    paymentURL,

                    "_blank",

                    "noopener,noreferrer"

                );


                paymentDemoOpened = true;

                confirmButton.disabled = false;

                googlePayButton.textContent =
                    "Open Google Pay again ↗";

            }
        );


        // Confirm demo booking

        form.addEventListener("submit", event => {

            event.preventDefault();


            if (amount > 0 && !paymentDemoOpened) {

                alert("Please open Google Pay first.");

                return;

            }


            const number =

                vehicleInput.value.trim().toUpperCase();


            if (!/^[A-Z0-9]{4,20}$/.test(number)) {

                alert(
                    "Enter a valid vehicle registration number."
                );

                return;

            }


            vehicleNumber = number;

            dialog.close("confirmed");

        });


        // Cancel checkout

        cancelButton.addEventListener(
            "click",
            () => {

                dialog.close("cancelled");

            }
        );


        dialog.addEventListener("close", () => {

            const result =

                dialog.returnValue === "confirmed"

                ? vehicleNumber

                : null;


            dialog.remove();

            resolve(result);

        });


        dialog.showModal();

        vehicleInput.focus();

    });

}


// ==========================================
// Create Booking and Save in MySQL
// ==========================================

async function reserveParking(lot, button) {

    if (!user || !search || parkingBusy) {

        return;

    }


    if (Number(lot.available_slots) <= 0) {

        alert("No parking slots available.");

        return;

    }


    if (
        new Date(search.start_time + "+05:30") <= new Date()
    ) {

        alert("The selected parking time has passed.");

        return;

    }


    parkingBusy = true;

    button.disabled = true;

    const bookingSearch = { ...search };

    const bookingUser = user;


    try {

        // Ask for vehicle number and demo payment

        const vehicleNumber =

            await showBookingCheckout(
                lot,
                bookingSearch
            );


        if (!vehicleNumber) {

            return;

        }


        if (bookingUser !== user) {

            alert("Your login session has changed.");

            return;

        }


        // Send booking data to Flask

        const data = await api(

            "/api/bookings",

            "POST",

            {

                parking_id: lot.parking_id,

                vehicle_number: vehicleNumber,

                vehicle_type: bookingSearch.vehicle,

                start_time: bookingSearch.start_time,

                end_time: bookingSearch.end_time

            }

        );


        // Display successful test booking

        alert(

            "Demo booking successful!\n\n" +

            "Booking ID: " + data.booking_id + "\n" +

            "Slot number: " + data.slot_number + "\n" +

            "Vehicle number: " + vehicleNumber + "\n" +

            "Total amount: ₹" + data.total_amount + "\n" +

            "Payment status: Test Only"

        );


        try {

            await loadBookings();

            await refreshAvailability();

        }

        catch (error) {

            alert(
                "Booking was saved, but the display could not refresh."
            );

            console.error(error);

        }


        $("bookings").scrollIntoView({

            behavior: "smooth"

        });

    }

    catch (error) {

        alert(error.message);

    }

    finally {

        parkingBusy = false;

        button.disabled =
            Number(lot.available_slots) <= 0;

    }

}


// ==========================================
// Retrieve Booking History
// ==========================================

async function loadBookings() {

    if (!user) {

        bookings = [];

        renderBookings();

        return;

    }


    const currentUser = user;

    const data = await api("/api/bookings");


    if (currentUser !== user) {

        return;

    }


    bookings = data.bookings;

    renderBookings();

}


// ==========================================
// Display Reservations
// ==========================================

function renderBookings() {

    const bookingList = $("bookingList");

    bookingList.replaceChildren();


    if (bookings.length === 0) {

        bookingList.innerHTML = `

            <div class="empty-state">

                <span class="empty-icon">P</span>

                <strong>No reservations yet</strong>

                <p>

                    Your parking reservations
                    will appear here.

                </p>

            </div>

        `;

        return;

    }


    for (const booking of bookings) {

        const row =
            document.createElement("article");

        row.className = "booking-row";


        const info =
            document.createElement("div");


        const title =
            document.createElement("h3");

        title.textContent =

            booking.parking_name +

            " | Slot " + booking.slot_number;


        const vehicle =
            document.createElement("p");

        vehicle.textContent =

            "Vehicle number: " +

            booking.vehicle_number +

            " | " + booking.vehicle_type;


        const timing =
            document.createElement("p");

        timing.textContent =

            String(booking.start_time)
                .replace("T", " ") +

            " to " +

            String(booking.end_time)
                .replace("T", " ");


        const amount =
            document.createElement("p");

        amount.textContent =

            "Total amount: ₹" +

            Number(booking.total_amount).toFixed(2);


        const payment =
            document.createElement("p");

        payment.textContent =

            "Payment status: " +

            booking.payment_status;


        const status =
            document.createElement("p");

        status.textContent =

            "Booking status: " +

            booking.booking_status;


        const code =
            document.createElement("small");

        code.textContent =

            "Booking ID: " + booking.booking_id;


        info.append(

            title,

            vehicle,

            timing,

            amount,

            payment,

            status,

            code

        );


        row.append(info);


        const bookingStart = new Date(

            booking.start_time + "+05:30"

        );


        if (
            booking.booking_status === "Confirmed" &&
            bookingStart > new Date()
        ) {

            const cancelButton =
                document.createElement("button");


            cancelButton.className =
                "button button-outline";


            cancelButton.textContent =
                "Cancel booking";


            cancelButton.addEventListener(
                "click",
                () => {

                    cancelBooking(
                        booking.booking_id,
                        cancelButton
                    );

                }
            );


            row.append(cancelButton);

        }


        bookingList.append(row);

    }

}


// ==========================================
// Cancel Booking
// ==========================================

async function cancelBooking(bookingId, button) {

    if (!user || parkingBusy) return;


    const confirmed = confirm(

        "Are you sure you want to cancel this reservation?"

    );


    if (!confirmed) return;


    button.disabled = true;

    parkingBusy = true;


    try {

        await api(

            "/api/bookings/" + bookingId + "/cancel",

            "POST",

            {}

        );


        alert("Booking cancelled successfully.");


        try {

            await loadBookings();

            if (search) {

                await refreshAvailability();

            }

        }

        catch (error) {

            alert(
                "Booking was cancelled, but the display could not refresh."
            );

            console.error(error);

        }

    }

    catch (error) {

        alert(error.message);

    }

    finally {

        parkingBusy = false;

        button.disabled = false;

    }

}


// ==========================================
// Start Website
// ==========================================

showLoginForm();

updateAccount();

renderBookings();

checkSession();