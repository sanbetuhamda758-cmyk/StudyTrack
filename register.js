// STUDYTRACK REGISTRATION
const supabaseClient = window.studyTrackSupabase;

const registerForm = document.getElementById("registerForm");
const fullNameInput = document.getElementById("fullName");
const registrationMethod = document.getElementById("registrationMethod");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmPasswordInput = document.getElementById("confirmPassword");
const phoneInput = document.getElementById("phoneNumber");
const emailSection = document.getElementById("emailSection");
const phoneSection = document.getElementById("phoneSection");
const registerButton = document.getElementById("registerButton");
const registerMessage = document.getElementById("registerMessage");

function showMessage(message, type) {
    registerMessage.textContent = message;
    registerMessage.className = "auth-message " + type;
    registerMessage.style.display = "block";
}

function toggleRegistrationMethod() {
    const isEmail = registrationMethod.value === "email";
    emailSection.style.display = isEmail ? "block" : "none";
    phoneSection.style.display = isEmail ? "none" : "block";

    emailInput.required = isEmail;
    passwordInput.required = isEmail;
    confirmPasswordInput.required = isEmail;
    phoneInput.required = !isEmail;
    registerMessage.style.display = "none";
}

registrationMethod.addEventListener("change", toggleRegistrationMethod);

registerForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const fullName = fullNameInput.value.trim();
    const method = registrationMethod.value;

    if (fullName.length < 3) {
        showMessage("Please enter your full name.", "error");
        return;
    }

    registerButton.disabled = true;
    registerButton.textContent = "Creating Account...";

    try {
        if (method === "email") {
            const email = emailInput.value.trim();
            const password = passwordInput.value;
            const confirmPassword = confirmPasswordInput.value;

            if (!email || !password || !confirmPassword) {
                throw new Error("Please complete all required fields.");
            }
            if (password.length < 8) {
                throw new Error("Password must contain at least 8 characters.");
            }
            if (password !== confirmPassword) {
                throw new Error("Passwords do not match.");
            }

            const { data, error } = await supabaseClient.auth.signUp({
                email,
                password,
                options: {
                    emailRedirectTo: window.location.origin + "/StudyTrack.html",
                    data: { full_name: fullName }
                }
            });

            if (error) throw error;

            if (data.user && !data.session) {
                showMessage("Registration successful! Check your email to confirm your account, then log in.", "success");
            } else {
                showMessage("Your account has been created. Opening StudyTrack...", "success");
                window.location.replace("StudyTrack.html");
            }
        } else if (method === "phone") {
            const phone = phoneInput.value.trim();

            if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
                throw new Error("Enter a valid international phone number, for example +251912345678.");
            }

            const { error } = await supabaseClient.auth.signInWithOtp({
                phone,
                options: {
                    shouldCreateUser: true,
                    data: { full_name: fullName }
                }
            });

            if (error) throw error;

            showMessage("Verification code sent. Phone-number registration still needs an OTP verification screen before you can log in.", "success");
        }
    } catch (error) {
        console.error("Registration Error:", error);
        showMessage(error.message || "Registration failed. Please try again.", "error");
    } finally {
        registerButton.disabled = false;
        registerButton.textContent = "Create Account";
    }
});

toggleRegistrationMethod();
