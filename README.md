# Math Motion Kids

An advanced, kid-friendly web application for learning math through **hand gestures** and real-time **camera tracking**.

## Features

- Real-time hand tracking with MediaPipe Hands
- Gesture-based number input (0-5 fingers)
- Gesture controls:
  - **Pinch (thumb + index close)** -> submit answer
  - **Two fingers (thumb + index)** -> skip/next
- Two modes:
  - **Math Adventure Game**
  - **Gesture Calculator**
- Multiple camera support:
  - Detects all available video input devices
  - Lets user switch among detected cameras
- Difficulty levels (Easy / Medium / Hard)
- Score, high score, streak, best streak, level, accuracy
- Countdown timer per question
- Achievement unlock system
- Voice feedback (can be toggled on/off)

## Project Structure

- `index.html` - app layout and controls
- `styles.css` - UI styling and animations
- `app.js` - hand gesture logic, math engine, camera integration

## Run the Application

This is a static web app.

### Option 1: Python HTTP server

```bash
python3 -m http.server 8080
```

Then open:

```text
http://localhost:8080
```

### Option 2: VS Code / Cursor Live Server

Open `index.html` using a local web server and allow camera access in browser.

## Camera Access Notes

- Browser must run in a secure context (localhost is fine).
- Allow camera permission when prompted.
- The app can list/select all cameras available to the operating system/browser.
- Direct access to remote machine cameras from another device is not possible unless that camera is exposed to the browser session.

## Gesture Input Guide

- Show 0-5 fingers to input digits.
- Hold gesture steady for around 1 second to confirm.
- Pinch to submit.
- Two-finger next gesture to skip/reset.

## About the PDF / Picture Requirements

The current repository did not include a PDF or image asset.  
Once you add them to the project, you can:

1. Update branding/content from those files.
2. Replace app text/theme to match your exact assignment specification.
3. Add custom visuals from the provided picture.

## Tech Stack

- HTML
- CSS
- JavaScript (ES Modules)
- MediaPipe Hands (CDN)
