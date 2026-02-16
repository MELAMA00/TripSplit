# TripSplit

TripSplit is a shared expense-splitting web app built with Vite + React + TypeScript.
Use it for trips, friend meetups, dates, rides, gas, food, and any group spending.

- Firebase Authentication (email/password + Google)
- Firebase Firestore sync per authenticated user
- No custom backend server or API routes

## Tech Stack

- Vite + React + TypeScript
- TailwindCSS
- React Context + Hooks (state management)
- Firebase Auth + Firestore (with local fallback repository still available)
- Vitest (unit tests)

## Features

### Groups

- Create group (name, base currency, optional notes)
- List groups
- Open group dashboard
- Delete group
- Duplicate group

### Participants

- Add participant
- Edit participant name
- Remove participant

### Profile

- Update username (unique across app users)
- Set birthday date
- Upload or remove avatar picture

### Expenses

- Add/edit/delete expense
- Fields: description, amount, currency, date, payer, included participants
- Split types:
  - Equal
  - Custom amounts
  - Percentages

### Settlement

- Per-currency balances (`totalPaid`, `totalOwed`, `net`)
- Per-currency transfer suggestions using greedy debtor/creditor matching
- Copy summary text (e.g., `Ahmed owes Sarah 32.50 EUR`)

### Export

- Export group data as JSON
- Export expenses as CSV

## Core Rules Implemented

- Currencies are never mixed in calculations.
- Integer cents are used internally to avoid floating point issues.
- Equal split uses:
  - `baseShare = floor(totalCents / n)`
  - `remainder = totalCents % n`
  - first `remainder` participants receive `+1` cent
- Custom split validates total equals expense amount.
- Percent split validates sum equals `100` and distributes cent remainder deterministically.

## Getting Started

### 1) Install dependencies

```bash
npm install
```

### 2) Run development server

```bash
npm run dev
```

### 3) Run unit tests

```bash
npm run test
```

### 4) Build production bundle

```bash
npm run build
```

### 5) Preview production build

```bash
npm run preview
```

## Project Structure

```text
src/
  components/
  context/
  lib/
  pages/
  storage/
  tests/
```

## Notes

- You must enable Firebase Auth providers (Email/Password and Google) in your Firebase project console.
- Firestore security rules should restrict data to `request.auth.uid`.
- Export provides a portable backup of each group and its expenses.

## Meeting Requests

Meeting invites are handled in-app only (no email sending).

- When creating a meeting, requested usernames are checked against existing app accounts.
- Only registered app users with a profile username can be requested.
- Requested users are added as participants for expense splitting.
- Invited users automatically receive the meeting in their account after they sign in.
- Meeting edits (participants/expenses/details) are synced to invited users via `meetingRequests` snapshots.

### Firestore Rules Needed

If invite delivery fails with a permissions error, add rules for the `meetingRequests` collection.

```txt
match /meetingRequests/{requestId} {
  allow create: if request.auth != null
    && request.resource.data.inviterUserId == request.auth.uid;

  allow read: if request.auth != null
    && (
      resource.data.inviterUserId == request.auth.uid
      || resource.data.invitedUserId == request.auth.uid
    );

  allow update: if request.auth != null
    && (
      request.auth.uid == resource.data.inviterUserId
      || request.auth.uid == resource.data.invitedUserId
    );
}
```

For unique username indexing, also allow signed-in users to manage their own record in `usernames`:

```txt
match /usernames/{usernameId} {
  allow read: if request.auth != null;
  allow create, update: if request.auth != null
    && request.resource.data.uid == request.auth.uid;
  allow delete: if request.auth != null
    && resource.data.uid == request.auth.uid;
}
```

### Complete Firestore Rules (copy/paste)

If you are unsure where to place snippets, replace your full Firestore rules with this complete file:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }

    match /meetingRequests/{requestId} {
      allow create: if request.auth != null
        && request.resource.data.inviterUserId == request.auth.uid;

      allow read: if request.auth != null
        && (
          resource.data.inviterUserId == request.auth.uid
          || resource.data.invitedUserId == request.auth.uid
        );

      allow update: if request.auth != null
        && (
          resource.data.inviterUserId == request.auth.uid
          || resource.data.invitedUserId == request.auth.uid
        );
    }

    match /usernames/{usernameId} {
      allow read: if request.auth != null;
      allow create, update: if request.auth != null
        && request.resource.data.uid == request.auth.uid;
      allow delete: if request.auth != null
        && resource.data.uid == request.auth.uid;
    }
  }
}
```
