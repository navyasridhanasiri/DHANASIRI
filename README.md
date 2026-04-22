# Math Motion Quest (Kids Hand-Gesture Math App)

Math Motion Quest is an interactive browser application where kids solve math problems using hand gestures and live camera tracking.

## Features

- Real-time hand tracking with camera access (MediaPipe Hands)
- Multi-camera selection (choose from available video input devices)
- Gesture-based controls:
  - Finger count to set answer (0-10)
  - Pinch gesture to submit
  - Closed fist to clear
  - Two open hands to skip
- Kid-friendly game modes:
  - Mixed, Addition, Subtraction, Multiplication, Division
  - Easy, Medium, Hard difficulty
  - Challenge, Speed Round, Practice styles
- Progress system:
  - Score, level, streak, lives, stars, best score
  - Achievements and recent challenge history
  - Local progress persistence with localStorage
- Voice coaching (speech synthesis feedback)
- Offline support via Service Worker + PWA manifest

## Run Locally

Because camera APIs require a secure context, run with localhost:

```bash
python3 -m http.server 8080
```

Then open:

```text
http://localhost:8080
```

## How to Use

1. Click **Start Camera** and allow camera permission.
2. Select game mode, difficulty, and play style.
3. Show fingers to set the answer.
4. Pinch thumb + index finger to submit answer.
5. Watch score, level, streak, and achievements update live.

## Notes

- This project is entirely client-side and runs in modern Chromium/Firefox browsers.
- For best hand detection quality, use good lighting and keep hands within camera view.
