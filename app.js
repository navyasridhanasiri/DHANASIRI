const videoEl = document.getElementById("video");
const canvasEl = document.getElementById("outputCanvas");
const canvasCtx = canvasEl.getContext("2d");

const trackingStatusEl = document.getElementById("trackingStatus");
const gestureBadgeEl = document.getElementById("gestureBadge");
const cameraSelectEl = document.getElementById("cameraSelect");
const refreshCamerasBtn = document.getElementById("refreshCamerasBtn");
const startCameraBtn = document.getElementById("startCameraBtn");
const stopCameraBtn = document.getElementById("stopCameraBtn");

const modeBadgeEl = document.getElementById("modeBadge");
const gameModeBtn = document.getElementById("gameModeBtn");
const calcModeBtn = document.getElementById("calcModeBtn");
const voiceToggleBtn = document.getElementById("voiceToggleBtn");

const gameView = document.getElementById("gameView");
const calcView = document.getElementById("calcView");
const difficultySelect = document.getElementById("difficultySelect");
const newQuestionBtn = document.getElementById("newQuestionBtn");
const questionText = document.getElementById("questionText");
const eventFeed = document.getElementById("eventFeed");
const achievementRack = document.getElementById("achievementRack");

const scoreValue = document.getElementById("scoreValue");
const highScoreValue = document.getElementById("highScoreValue");
const levelValue = document.getElementById("levelValue");
const streakValue = document.getElementById("streakValue");
const bestStreakValue = document.getElementById("bestStreakValue");
const accuracyValue = document.getElementById("accuracyValue");
const timeValue = document.getElementById("timeValue");

const calcAEl = document.getElementById("calcA");
const calcOpEl = document.getElementById("calcOp");
const calcBEl = document.getElementById("calcB");
const calcResultEl = document.getElementById("calcResult");
const calcResetBtn = document.getElementById("calcResetBtn");

const CAMERA_SETTINGS = {
  width: 960,
  height: 540,
};

let currentMode = "game";
let camera = null;
let mediaStream = null;
let hands = null;
let cameraDevices = [];
let currentDeviceId = "";
let isVoiceEnabled = true;
let countdownTimer = null;
let lastGesture = "none";
let gestureHoldSince = 0;
let confirmedGesture = "none";
let lastProcessedGestureAt = 0;

const gameState = {
  score: 0,
  highScore: Number(localStorage.getItem("mathMotionHighScore") || 0),
  level: 1,
  streak: 0,
  bestStreak: Number(localStorage.getItem("mathMotionBestStreak") || 0),
  correct: 0,
  total: 0,
  timeLeft: 0,
  question: null,
  achievements: JSON.parse(localStorage.getItem("mathMotionAchievements") || "[]"),
};

const calcState = {
  a: null,
  b: null,
  op: null,
};

const operators = ["+", "-", "*", "/"];
const GESTURE_NUMBER_PATTERN = /^[0-5]+$/;

function logEvent(message, type = "info") {
  const div = document.createElement("div");
  div.className = `event-item ${type}`;
  div.textContent = `${new Date().toLocaleTimeString()} - ${message}`;
  eventFeed.prepend(div);
  const items = eventFeed.querySelectorAll(".event-item");
  if (items.length > 30) {
    items[items.length - 1].remove();
  }
}

function speak(message) {
  if (!isVoiceEnabled || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.rate = 1;
  utterance.pitch = 1.2;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function canBeEnteredWithGestures(value) {
  if (!Number.isInteger(value) || value < 0) return false;
  return GESTURE_NUMBER_PATTERN.test(String(value));
}

function updateStats() {
  scoreValue.textContent = String(gameState.score);
  highScoreValue.textContent = String(gameState.highScore);
  levelValue.textContent = String(gameState.level);
  streakValue.textContent = String(gameState.streak);
  bestStreakValue.textContent = String(gameState.bestStreak);
  const accuracy = gameState.total ? Math.round((gameState.correct / gameState.total) * 100) : 0;
  accuracyValue.textContent = `${accuracy}%`;
  timeValue.textContent = gameState.timeLeft > 0 ? `${gameState.timeLeft}s` : "--";
}

function updateCalcView() {
  calcAEl.textContent = calcState.a ?? "--";
  calcOpEl.textContent = calcState.op ?? "--";
  calcBEl.textContent = calcState.b ?? "--";

  if (calcState.a === null || calcState.b === null || !calcState.op) {
    calcResultEl.textContent = "--";
    return;
  }

  let result = 0;
  if (calcState.op === "+") result = calcState.a + calcState.b;
  if (calcState.op === "-") result = calcState.a - calcState.b;
  if (calcState.op === "*") result = calcState.a * calcState.b;
  if (calcState.op === "/") result = calcState.b === 0 ? "Error" : (calcState.a / calcState.b).toFixed(2);
  calcResultEl.textContent = String(result);
}

function renderAchievements() {
  const allAchievements = [
    { id: "first_win", label: "First Correct Answer" },
    { id: "streak_3", label: "3 Correct Streak" },
    { id: "streak_5", label: "5 Correct Streak" },
    { id: "score_100", label: "Score 100+" },
    { id: "level_5", label: "Level 5 Reached" },
  ];

  achievementRack.innerHTML = "";
  for (const a of allAchievements) {
    const unlocked = gameState.achievements.includes(a.id);
    const chip = document.createElement("span");
    chip.className = `achievement ${unlocked ? "unlocked" : "locked"}`;
    chip.textContent = unlocked ? `Unlocked: ${a.label}` : `Locked: ${a.label}`;
    achievementRack.appendChild(chip);
  }
}

function unlockAchievement(id, text) {
  if (gameState.achievements.includes(id)) return;
  gameState.achievements.push(id);
  localStorage.setItem("mathMotionAchievements", JSON.stringify(gameState.achievements));
  renderAchievements();
  logEvent(`Achievement unlocked: ${text}`, "success");
  speak(`Great job! ${text}`);
}

function setTrackingStatus(text, style = "neutral") {
  trackingStatusEl.textContent = text;
  trackingStatusEl.className = `pill ${style}`;
}

function setMode(mode) {
  currentMode = mode;
  if (mode === "game") {
    gameView.classList.remove("hidden");
    calcView.classList.add("hidden");
    modeBadgeEl.textContent = "Game Mode";
    modeBadgeEl.className = "pill info";
    gameModeBtn.classList.add("active");
    calcModeBtn.classList.remove("active");
  } else {
    gameView.classList.add("hidden");
    calcView.classList.remove("hidden");
    modeBadgeEl.textContent = "Calculator Mode";
    modeBadgeEl.className = "pill success";
    calcModeBtn.classList.add("active");
    gameModeBtn.classList.remove("active");
  }
}

function getFingerStates(landmarks) {
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const indexTip = landmarks[8];
  const indexPip = landmarks[6];
  const middleTip = landmarks[12];
  const middlePip = landmarks[10];
  const ringTip = landmarks[16];
  const ringPip = landmarks[14];
  const pinkyTip = landmarks[20];
  const pinkyPip = landmarks[18];

  const thumbOpen = thumbTip.x < thumbIp.x;
  const indexOpen = indexTip.y < indexPip.y;
  const middleOpen = middleTip.y < middlePip.y;
  const ringOpen = ringTip.y < ringPip.y;
  const pinkyOpen = pinkyTip.y < pinkyPip.y;

  return [thumbOpen, indexOpen, middleOpen, ringOpen, pinkyOpen];
}

function fingerCountToDigit(fingerStates) {
  return fingerStates.filter(Boolean).length;
}

function classifyGesture(landmarks) {
  const fingers = getFingerStates(landmarks);
  const count = fingerCountToDigit(fingers);
  const [thumb, index, middle, ring, pinky] = fingers;

  const pinchDistance = Math.hypot(
    landmarks[4].x - landmarks[8].x,
    landmarks[4].y - landmarks[8].y
  );

  if (pinchDistance < 0.05) return "submit";
  if (thumb && index && !middle && !ring && !pinky) return "next";
  return String(count);
}

function generateQuestion() {
  const difficulty = difficultySelect.value;
  let min = 0;
  let max = 20;
  let pool = ["+", "-"];
  let timeLimit = 20;

  if (difficulty === "medium") {
    min = 3;
    max = 30;
    pool = ["+", "-", "*"];
    timeLimit = 18;
  } else if (difficulty === "hard") {
    min = 5;
    max = 35;
    pool = ["+", "-", "*", "/"];
    timeLimit = 15;
  }

  let selectedQuestion = null;
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const op = pool[Math.floor(Math.random() * pool.length)];
    let a = Math.floor(Math.random() * (max - min + 1)) + min;
    let b = Math.floor(Math.random() * (max - min + 1)) + min;
    let answer = 0;
    let text = "";

    if (op === "+") {
      answer = a + b;
      text = `${a} + ${b} = ?`;
    } else if (op === "-") {
      if (a < b) [a, b] = [b, a];
      answer = a - b;
      text = `${a} - ${b} = ?`;
    } else if (op === "*") {
      a = Math.floor(Math.random() * 16) + 1;
      b = Math.floor(Math.random() * 12) + 1;
      answer = a * b;
      text = `${a} * ${b} = ?`;
    } else if (op === "/") {
      const divisor = Math.floor(Math.random() * 9) + 1;
      const quotient = Math.floor(Math.random() * 30) + 1;
      const dividend = divisor * quotient;
      answer = quotient;
      text = `${dividend} / ${divisor} = ?`;
    }

    if (canBeEnteredWithGestures(answer)) {
      selectedQuestion = { text, answer };
      break;
    }
  }

  if (!selectedQuestion) {
    selectedQuestion = { text: "10 + 5 = ?", answer: 15 };
    logEvent("Fallback question generated to keep gesture input valid.", "warn");
  }

  gameState.question = {
    text: selectedQuestion.text,
    answer: selectedQuestion.answer,
    startedAt: Date.now(),
    inputBuffer: "",
    maxInputLength: String(selectedQuestion.answer).length,
  };
  gameState.timeLeft = timeLimit;
  updateStats();
  questionText.textContent = gameState.question.text;
  startCountdown();
  speak(`Solve this. ${selectedQuestion.text.replace(" = ?", "")}`);
}

function startCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    if (!gameState.question) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      return;
    }
    gameState.timeLeft -= 1;
    updateStats();
    if (gameState.timeLeft <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      handleTimeout();
    }
  }, 1000);
}

function handleTimeout() {
  logEvent("Time is up! Generating a new question.", "warn");
  speak("Time is up. Try another one!");
  gameState.streak = 0;
  gameState.total += 1;
  updateStats();
  generateQuestion();
}

function processGameGesture(gesture) {
  if (!gameState.question) return;

  if (gesture === "submit") {
    if (!gameState.question.inputBuffer) {
      logEvent("No answer entered yet.", "warn");
      return;
    }
    const answerNum = Number(gameState.question.inputBuffer);
    const isCorrect = answerNum === gameState.question.answer;
    gameState.total += 1;
    if (isCorrect) {
      gameState.correct += 1;
      gameState.streak += 1;
      gameState.score += 10 + gameState.streak * 2;
      if (gameState.score > gameState.highScore) {
        gameState.highScore = gameState.score;
        localStorage.setItem("mathMotionHighScore", String(gameState.highScore));
      }
      if (gameState.streak > gameState.bestStreak) {
        gameState.bestStreak = gameState.streak;
        localStorage.setItem("mathMotionBestStreak", String(gameState.bestStreak));
      }
      gameState.level = 1 + Math.floor(gameState.score / 60);
      logEvent(`Correct! You answered ${answerNum}.`, "success");
      document.body.classList.add("flash-success");
      setTimeout(() => document.body.classList.remove("flash-success"), 450);
      speak("Awesome! Correct answer!");
      if (gameState.correct >= 1) unlockAchievement("first_win", "First Correct Answer");
      if (gameState.streak >= 3) unlockAchievement("streak_3", "3 in a row");
      if (gameState.streak >= 5) unlockAchievement("streak_5", "5 in a row");
      if (gameState.score >= 100) unlockAchievement("score_100", "Scored 100 points");
      if (gameState.level >= 5) unlockAchievement("level_5", "Reached level 5");
    } else {
      logEvent(`Not correct. Entered ${answerNum}, expected ${gameState.question.answer}.`, "error");
      document.body.classList.add("flash-error");
      setTimeout(() => document.body.classList.remove("flash-error"), 450);
      speak("Nice try. Keep going!");
      gameState.streak = 0;
      gameState.score = Math.max(0, gameState.score - 4);
    }
    updateStats();
    generateQuestion();
    return;
  }

  if (gesture === "next") {
    logEvent("Skipped question by gesture.", "warn");
    speak("Skipping this one.");
    gameState.streak = 0;
    gameState.total += 1;
    updateStats();
    generateQuestion();
    return;
  }

  if (/^\d$/.test(gesture)) {
    const maxLength = gameState.question.maxInputLength || 1;
    if (gameState.question.inputBuffer.length >= maxLength) {
      gameState.question.inputBuffer = "";
    }
    gameState.question.inputBuffer += gesture;
    questionText.textContent = `${gameState.question.text}  Your Answer: ${gameState.question.inputBuffer}`;
    logEvent(`Digit captured: ${gesture}`, "info");
  }
}

function processCalcGesture(gesture) {
  if (gesture === "submit") {
    updateCalcView();
    logEvent("Calculated using current values.", "success");
    speak("Calculation done.");
    return;
  }

  if (gesture === "next") {
    calcState.a = null;
    calcState.b = null;
    calcState.op = null;
    updateCalcView();
    logEvent("Calculator cleared by gesture.", "warn");
    return;
  }

  if (!/^\d$/.test(gesture)) return;
  const digit = Number(gesture);

  if (calcState.a === null) {
    calcState.a = digit;
    logEvent(`Calculator first number set to ${digit}.`);
  } else if (calcState.op === null) {
    if (digit >= 1 && digit <= 4) {
      calcState.op = operators[digit - 1];
      logEvent(`Calculator operator set to ${calcState.op}.`);
    } else {
      logEvent("Use digits 1-4 to pick operator.", "warn");
    }
  } else if (calcState.b === null) {
    calcState.b = digit;
    logEvent(`Calculator second number set to ${digit}.`);
  } else {
    calcState.a = digit;
    calcState.op = null;
    calcState.b = null;
    logEvent("Calculator restarted with new first number.");
  }
  updateCalcView();
}

function processConfirmedGesture(gesture) {
  const now = Date.now();
  if (now - lastProcessedGestureAt < 700) return;
  lastProcessedGestureAt = now;

  if (currentMode === "game") processGameGesture(gesture);
  else processCalcGesture(gesture);
}

function onResults(results) {
  canvasEl.width = videoEl.videoWidth || CAMERA_SETTINGS.width;
  canvasEl.height = videoEl.videoHeight || CAMERA_SETTINGS.height;

  canvasCtx.save();
  canvasCtx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  canvasCtx.drawImage(results.image, 0, 0, canvasEl.width, canvasEl.height);

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    for (const landmarks of results.multiHandLandmarks) {
      drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, { color: "#7f8cff", lineWidth: 3 });
      drawLandmarks(canvasCtx, landmarks, { color: "#15d0ff", lineWidth: 1, radius: 4 });

      const gesture = classifyGesture(landmarks);
      gestureBadgeEl.textContent = `Gesture: ${gesture}`;

      if (gesture === lastGesture) {
        if (Date.now() - gestureHoldSince > 900 && confirmedGesture !== gesture) {
          confirmedGesture = gesture;
          processConfirmedGesture(gesture);
        }
      } else {
        lastGesture = gesture;
        confirmedGesture = "none";
        gestureHoldSince = Date.now();
      }
    }
    setTrackingStatus("Tracking Hand", "success");
  } else {
    setTrackingStatus("No hand detected", "warn");
    gestureBadgeEl.textContent = "Gesture: --";
    lastGesture = "none";
    confirmedGesture = "none";
  }

  canvasCtx.restore();
}

async function populateCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    cameraDevices = devices.filter((d) => d.kind === "videoinput");
    cameraSelectEl.innerHTML = "";
    if (!cameraDevices.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No camera found";
      cameraSelectEl.appendChild(option);
      logEvent("No camera devices discovered.", "error");
      return;
    }

    cameraDevices.forEach((device, index) => {
      const option = document.createElement("option");
      option.value = device.deviceId;
      option.textContent = device.label || `Camera ${index + 1}`;
      cameraSelectEl.appendChild(option);
    });

    if (currentDeviceId) {
      cameraSelectEl.value = currentDeviceId;
    } else {
      currentDeviceId = cameraDevices[0].deviceId;
      cameraSelectEl.value = currentDeviceId;
    }
    logEvent(`Found ${cameraDevices.length} camera device(s).`, "success");
  } catch (err) {
    logEvent(`Error listing cameras: ${err.message}`, "error");
  }
}

function stopExistingMedia() {
  if (camera) {
    camera.stop();
    camera = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  setTrackingStatus("Stopped", "neutral");
}

async function startCamera() {
  try {
    stopExistingMedia();
    setTrackingStatus("Requesting Permission...", "info");

    currentDeviceId = cameraSelectEl.value || currentDeviceId;
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: currentDeviceId ? { exact: currentDeviceId } : undefined,
        width: { ideal: CAMERA_SETTINGS.width },
        height: { ideal: CAMERA_SETTINGS.height },
      },
      audio: false,
    });

    videoEl.srcObject = mediaStream;
    await videoEl.play();

    if (!hands) {
      hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
      });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.7,
        minTrackingConfidence: 0.6,
      });
      hands.onResults(onResults);
    }

    camera = new Camera(videoEl, {
      onFrame: async () => {
        if (hands) {
          await hands.send({ image: videoEl });
        }
      },
      width: CAMERA_SETTINGS.width,
      height: CAMERA_SETTINGS.height,
    });
    camera.start();
    setTrackingStatus("Running", "success");
    logEvent("Camera started and hand tracking active.", "success");
  } catch (err) {
    setTrackingStatus("Camera Error", "error");
    logEvent(`Failed to start camera: ${err.message}`, "error");
  }
}

function wireEvents() {
  refreshCamerasBtn.addEventListener("click", populateCameras);
  startCameraBtn.addEventListener("click", startCamera);
  stopCameraBtn.addEventListener("click", () => {
    stopExistingMedia();
    logEvent("Camera stopped by user.");
  });

  cameraSelectEl.addEventListener("change", () => {
    currentDeviceId = cameraSelectEl.value;
    logEvent("Selected camera changed.");
  });

  gameModeBtn.addEventListener("click", () => setMode("game"));
  calcModeBtn.addEventListener("click", () => setMode("calc"));

  voiceToggleBtn.addEventListener("click", () => {
    isVoiceEnabled = !isVoiceEnabled;
    voiceToggleBtn.textContent = `Voice: ${isVoiceEnabled ? "On" : "Off"}`;
    logEvent(`Voice feedback turned ${isVoiceEnabled ? "on" : "off"}.`);
  });

  newQuestionBtn.addEventListener("click", () => {
    generateQuestion();
    logEvent("New question generated.");
  });

  difficultySelect.addEventListener("change", () => {
    logEvent(`Difficulty changed to ${difficultySelect.value}.`);
    generateQuestion();
  });

  calcResetBtn.addEventListener("click", () => {
    calcState.a = null;
    calcState.b = null;
    calcState.op = null;
    updateCalcView();
    logEvent("Calculator reset.");
  });

  window.addEventListener("beforeunload", () => {
    stopExistingMedia();
    if (countdownTimer) clearInterval(countdownTimer);
  });
}

async function init() {
  updateStats();
  updateCalcView();
  renderAchievements();
  setMode("game");
  wireEvents();
  await populateCameras();
  logEvent("Math Motion Kids is ready!");
}

init();
