const supabaseClient = window.studyTrackSupabase;

const resetForm = document.getElementById("resetPasswordForm");
const newPassword = document.getElementById("newPassword");
const confirmPassword = document.getElementById("confirmPassword");
const resetButton = document.getElementById("resetButton");
const resetMessage = document.getElementById("resetMessage");

// Display messages
function showResetMessage(message, type) {
    resetMessage.textContent = message;
    resetMessage.className = "auth-message " + type;
}

// Check whether the recovery link created a valid session
async function checkRecoverySession() {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error || !data.session) {
        showResetMessage(
            "Invalid or expired password-reset link. Please request another one.",
            "error"
        );

        resetButton.disabled = true;
        return false;
    }

    return true;
}

// Update password
resetForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    if (newPassword.value !== confirmPassword.value) {
        showResetMessage("Passwords do not match.", "error");
        return;
    }

    if (newPassword.value.length < 8) {
        showResetMessage("Password must contain at least 8 characters.", "error");
        return;
    }

    resetButton.disabled = true;
    resetButton.textContent = "Updating...";

    try {
        const validSession = await checkRecoverySession();

        if (!validSession) return;

        const { error } = await supabaseClient.auth.updateUser({
            password: newPassword.value
        });

        if (error) throw error;

        showResetMessage(
            "Password updated successfully! You can now log in.",
            "success"
        );

        await supabaseClient.auth.signOut();

        setTimeout(() => {
            window.location.replace("login.html");
        }, 2000);

    } catch (error) {
        showResetMessage(error.message, "error");
    } finally {
        resetButton.disabled = false;
        resetButton.textContent = "Update Password";
    }
});

// Initialize
checkRecoverySession();