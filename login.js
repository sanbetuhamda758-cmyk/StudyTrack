const supabaseClient = window.studyTrackSupabase;

const loginForm = document.getElementById("loginForm");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");
const forgotPasswordButton = document.getElementById("forgotPassword");

function showLoginMessage(message, type) {
    loginMessage.textContent = message;
    loginMessage.className = "auth-message " + type;
}

(async function redirectIfAlreadyLoggedIn() {
    const { data } = await supabaseClient.auth.getSession();
    if (data.session) {
        window.location.replace("StudyTrack.html");
    }
})();

loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    loginButton.disabled = true;
    loginButton.textContent = "Logging in...";
    showLoginMessage("", "");

    try {
        const { error } = await supabaseClient.auth.signInWithPassword({
            email: loginEmail.value.trim(),
            password: loginPassword.value
        });

        if (error) throw error;

        showLoginMessage("Login successful. Opening your dashboard...", "success");
        window.location.replace("StudyTrack.html");
    } catch (error) {
        showLoginMessage(error.message || "Login failed. Please try again.", "error");
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "Log In";
    }
});

forgotPasswordButton.addEventListener("click", async function () {
    const email = loginEmail.value.trim();

    if (!email) {
        showLoginMessage("Enter your email address first, then select Forgot password.", "error");
        loginEmail.focus();
        return;
    }

    forgotPasswordButton.disabled = true;
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin + "/reset-password.html"
        });
        if (error) throw error;
        showLoginMessage("If the email is registered, Supabase will send password-reset instructions.", "success");
    } catch (error) {
        showLoginMessage(error.message || "Could not request a password reset.", "error");
    } finally {
        forgotPasswordButton.disabled = false;
    }
});
