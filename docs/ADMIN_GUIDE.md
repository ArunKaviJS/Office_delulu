# Organizer Admin Guide

## 1. Signing In

1. Open `/admin` and sign in using your configured `ADMIN_USERNAME` and password.
2. Sessions use `HttpOnly` signed cookies and CSRF protection.

## 2. Connecting Outlook

1. Click **Connect Outlook** in the **Microsoft Outlook Mail** panel.
2. Complete Microsoft's login and consent prompt.
3. Verify the status badge turns green (**Connected**) and shows your sender email.

## 3. Creating & Testing Safely

- Use **Test Mode** when creating a sandbox campaign (`Test Mode` checkbox).
- Use **Send Test Email** to deliver a `[TEST]` sample email to a single address you specify — this never emails the 8 participants.
- Use **Reset Test-Mode Data Only** to clean up test campaigns without affecting any live campaign.

## 4. Managing the 8 Participants

1. Add the 8 colleagues and assign each a unique letter from `S, E, N, I, O, R, Q, A`.
2. Each letter defaults to a distinct Christmas interaction, which you can customize from the dropdown.
3. Use **Swap Letters** to quickly trade letters between two participants.
4. If you change a participant's letter or email **after** their email was already sent, the dashboard displays a warning because they may already know their previous assignment.
5. Token controls let you **Copy**, **Regenerate**, **Revoke/Restore**, or expire individual links.

## 5. Configuring the Senior QA Final Recipient

- Choose **Separate recipient** if the Senior QA person is not one of the 8 participants, or **One of the 8 participants** if they are also playing one of the 8 letters.
- The Senior QA final link (`/final/{token}`) is completely separate from every participant link.

## 6. Previewing & Sending

1. Click **Preview All Emails** to inspect all 8 individualized HTML and plain-text emails plus the Senior QA email.
2. Click **Send All 8 Participant Emails** and confirm in the dialog. All 8 recipients are attempted even if one fails; already-sent participants are skipped to prevent duplicates.
3. Click **Send Final Email** to send the Senior QA recipient their separate final link in advance.
4. Check **Email Delivery Logs** for timestamps, Graph request IDs, or any error summary. Individual **Resend** buttons are available if someone missed an email.
