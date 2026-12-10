# Confirmed Office Secret Santa Mystery Flow & Secrecy Rules

## Confirmed Game Flow

1. **Setup**: The organizer enters the 8 participants' names and email addresses and assigns one unique letter from `S, E, N, I, O, R, Q, A` to each participant.
2. **Senior QA Assignment**: The organizer records the actual Senior QA recipient's email (either one of the 8 participants or a separate recipient).
3. **Dispatch**: All 8 participant emails are sent together, and the separate Senior QA final-link email is sent to the Senior QA recipient in advance (with instructions not to open it until asked).
4. **Independent Discovery**: Each participant opens their own `/p/{token}` link whenever they want, in any order, completes their festive interaction, and receives only their single assigned letter with the instruction: *"Keep this letter safe. Bring it when the group gathers."*
5. **Physical Gathering**: Colleagues contact one another, gather physically in the office, and combine their 8 letters to discover **SENIORQA**.
6. **Verbal Cue**: The participant holding letter **A** tells the actual Senior QA person to check their email and open the separate final link (`/final/{token}`).
7. **Final Reveal**: Opening `/final/{token}` launches the cinematic Christmas mystery page telling the group that a special surprise is hidden somewhere inside the office and inviting them to find it together.

## Strict Secrecy Rules

- **No QR codes** anywhere in the application or emails.
- **No full-word spoilers**: Neither participant pages nor participant emails ever display `SENIORQA` or other participants' letters.
- **No offline gift or location spoilers**: The physical surprise details and physical hiding location are handled strictly offline and are never stored in public APIs, participant/final pages, browser titles, metadata, or emails.
