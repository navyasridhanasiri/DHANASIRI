"use strict";

const appState = {
  cameraStream: null,
  mediaPipeHands: null,
  isCameraRunning: false,
  isProcessingFrame: false,
  selectedAnswer: null,
  score: 0,
  level: 1,
  streak: 0,
  lives: 5,
  stars: 0,
  bestScore: 0,
  gameMode: "mixed",
  difficulty: "easy",
  playStyle: "challenge",
  voiceEnabled: true,
  currentProblem: null,
  history: [],
  achievements: new Set(),
  lastGestureAt: 0,
  timerId: null,
  timeLeft: null,
  lastFingerCount: null,
  fingerStableFrames: 0,
};

const elements = {
  cameraSelect: document.getElementById("cameraSelect"),
  startCameraBtn: document.getElementById("startCameraBtn"),
  stopCameraBtn: document.getElementById("stopCameraBtn"),
  modeSelect: document.getElementById("modeSelect"),
  difficultySelect: document.getElementById("difficultySelect"),
  playStyleSelect: document.getElementById("playStyleSelect"),
  voiceToggle: document.getElementById("voiceToggle"),
  submitBtn: document.getElementById("submitBtn"),
  clearBtn: document.getElementById("clearBtn"),
  nextBtn: document.getElementById("nextBtn"),
  resetBtn: document.getElementById("resetBtn"),
  cameraFeed: document.getElementById("cameraFeed"),
  outputCanvas: document.getElementById("outputCanvas"),
  cameraStatus: document.getElementById("cameraStatus"),
  problemText: document.getElementById("problemText"),
  answerText: document.getElementById("answerText"),
  timerText: document.getElementById("timerText"),
  feedback: document.getElementById("feedback"),
  scoreText: document.getElementById("scoreText"),
  levelText: document.getElementById("levelText"),
  streakText: document.getElementById("streakText"),
  livesText: document.getElementById("livesText"),
  starsText: document.getElementById("starsText"),
  bestScoreText: document.getElementById("bestScoreText"),
  achievementList: document.getElementById("achievementList"),
  historyList: document.getElementById("historyList"),
};

const canvasContext = elements.outputCanvas.getContext("2d");
const STORAGE_KEY = "math-motion-quest-progress-v1";
const GESTURE_COOLDOWN_MS = 1300;

function bootstrap() {
  loadProgress();
  registerEvents();
  renderStats();
  renderAchievements();
  renderHistory();
  refreshTimerDisplay();
  enumerateCameras();
  generateNextProblem();
  registerServiceWorker();
}

function registerEvents() {
  elements.startCameraBtn.addEventListener("click", startCamera);
  elements.stopCameraBtn.addEventListener("click", stopCamera);
  elements.modeSelect.addEventListener("change", () => {
    appState.gameMode = elements.modeSelect.value;
    generateNextProblem();
  });
  elements.difficultySelect.addEventListener("change", () => {
    appState.difficulty = elements.difficultySelect.value;
    generateNextProblem();
  });
  elements.playStyleSelect.addEventListener("change", () => {
    appState.playStyle = elements.playStyleSelect.value;
    restartRoundTimer();
  });
  elements.voiceToggle.addEventListener("change", () => {
    appState.voiceEnabled = elements.voiceToggle.checked;
  });
  elements.submitBtn.addEventListener("click", submitAnswer);
  elements.clearBtn.addEventListener("click", () => setAnswer(null, "Answer cleared"));
  elements.nextBtn.addEventListener("click", () => handleSkip("Skipped by player"));
  elements.resetBtn.addEventListener("click", resetProgress);
}

async function enumerateCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    elements.cameraSelect.innerHTML = "";
    cameras.forEach((camera, index) => {
      const option = document.createElement("option");
      option.value = camera.deviceId;
      option.textContent = camera.label || `Camera ${index + 1}`;
      elements.cameraSelect.appendChild(option);
    });

    if (!cameras.length) {
      elements.cameraStatus.textContent = "No cameras found.";
    }
  } catch (error) {
    updateFeedback("Unable to list cameras. Check permissions.", true);
  }
}

async function startCamera() {
  if (appState.isCameraRunning) {
    updateFeedback("Camera is already running.");
    return;
  }

  const selectedDeviceId = elements.cameraSelect.value;
  const videoConstraints = selectedDeviceId
    ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
    : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    appState.cameraStream = stream;
    elements.cameraFeed.srcObject = stream;
    await elements.cameraFeed.play();
    appState.isCameraRunning = true;
    elements.cameraStatus.textContent = "Camera active";
    updateFeedback("Camera started. Show your fingers to answer!");
    initializeHandTracking();
    startFrameLoop();
    restartRoundTimer();
  } catch (error) {
    updateFeedback("Could not start camera. Please allow access.", true);
  }
}

function stopCamera() {
  if (!appState.cameraStream) {
    updateFeedback("Camera is not active.");
    return;
  }

  const tracks = appState.cameraStream.getTracks();
  tracks.forEach((track) => track.stop());
  appState.cameraStream = null;
  appState.isCameraRunning = false;
  elements.cameraFeed.srcObject = null;
  canvasContext.clearRect(0, 0, elements.outputCanvas.width, elements.outputCanvas.height);
  elements.cameraStatus.textContent = "Camera is stopped";
  updateFeedback("Camera stopped.");
}

function initializeHandTracking() {
  if (appState.mediaPipeHands) {
    return;
  }

  appState.mediaPipeHands = new window.Hands({
    locateFile(file) {
      return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
    },
  });

  appState.mediaPipeHands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.6,
  });

  appState.mediaPipeHands.onResults((results) => {
    renderHandResults(results);
    interpretGestures(results);
  });
}

async function startFrameLoop() {
  if (!appState.isCameraRunning || appState.isProcessingFrame || !appState.mediaPipeHands) {
    requestAnimationFrame(startFrameLoop);
    return;
  }

  appState.isProcessingFrame = true;
  try {
    await appState.mediaPipeHands.send({ image: elements.cameraFeed });
  } catch (_error) {
    // Keep loop alive if a transient frame fails.
  } finally {
    appState.isProcessingFrame = false;
    requestAnimationFrame(startFrameLoop);
  }
}

function renderHandResults(results) {
  const width = elements.cameraFeed.videoWidth || 1280;
  const height = elements.cameraFeed.videoHeight || 720;
  elements.outputCanvas.width = width;
  elements.outputCanvas.height = height;

  canvasContext.save();
  canvasContext.clearRect(0, 0, width, height);
  canvasContext.drawImage(results.image, 0, 0, width, height);

  if (results.multiHandLandmarks) {
    for (const landmarks of results.multiHandLandmarks) {
      window.drawConnectors(canvasContext, landmarks, window.HAND_CONNECTIONS, {
        color: "#00ffc3",
        lineWidth: 3,
      });
      window.drawLandmarks(canvasContext, landmarks, {
        color: "#ff006a",
        radius: 4,
      });
    }
  }
  canvasContext.restore();
}

function interpretGestures(results) {
  const now = Date.now();
  const inCooldown = now - appState.lastGestureAt < GESTURE_COOLDOWN_MS;
  const landmarksSets = results.multiHandLandmarks || [];

  if (!landmarksSets.length) {
    appState.lastFingerCount = null;
    appState.fingerStableFrames = 0;
    return;
  }

  const fingerCount = landmarksSets.reduce((sum, landmarks) => sum + computeFingerCount(landmarks), 0);
  if (fingerCount === appState.lastFingerCount) {
    appState.fingerStableFrames += 1;
  } else {
    appState.lastFingerCount = fingerCount;
    appState.fingerStableFrames = 0;
  }

  if (appState.fingerStableFrames > 3 && fingerCount >= 0 && fingerCount <= 10) {
    setAnswer(fingerCount, `Detected ${fingerCount}`);
  }

  if (inCooldown) {
    return;
  }

  const firstHand = landmarksSets[0];
  const secondHand = landmarksSets[1] || null;

  if (isPinchGesture(firstHand)) {
    appState.lastGestureAt = now;
    submitAnswer();
    return;
  }

  if (isClosedFist(firstHand)) {
    appState.lastGestureAt = now;
    setAnswer(null, "Cleared with fist");
    return;
  }

  if (firstHand && secondHand && computeFingerCount(firstHand) >= 4 && computeFingerCount(secondHand) >= 4) {
    appState.lastGestureAt = now;
    handleSkip("Skipped with two hands");
  }
}

function computeFingerCount(landmarks) {
  const tips = [8, 12, 16, 20];
  const pips = [6, 10, 14, 18];
  let count = 0;

  for (let i = 0; i < tips.length; i += 1) {
    if (landmarks[tips[i]].y < landmarks[pips[i]].y) {
      count += 1;
    }
  }

  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  if (thumbTip.x > thumbIp.x + 0.02 || thumbTip.x < thumbIp.x - 0.02) {
    count += 1;
  }

  return Math.min(count, 5);
}

function isPinchGesture(landmarks) {
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const distance = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);
  return distance < 0.04;
}

function isClosedFist(landmarks) {
  const tipIds = [8, 12, 16, 20];
  const folded = tipIds.every((tipId) => landmarks[tipId].y > landmarks[tipId - 2].y);
  return folded;
}

function setAnswer(value, message) {
  appState.selectedAnswer = value;
  elements.answerText.textContent = value === null ? "--" : String(value);
  if (message) {
    updateFeedback(message);
  }
}

function submitAnswer() {
  if (!appState.currentProblem) {
    return;
  }

  if (appState.selectedAnswer === null) {
    updateFeedback("Show a number first.", true);
    speak("Show a number with your fingers first.");
    return;
  }

  const isCorrect = Number(appState.selectedAnswer) === Number(appState.currentProblem.answer);
  if (isCorrect) {
    handleCorrectAnswer();
  } else {
    handleWrongAnswer();
  }

  generateNextProblem();
}

function handleCorrectAnswer() {
  appState.streak += 1;
  const basePoints = appState.playStyle === "speed" ? 15 : 10;
  const bonus = Math.min(appState.streak * 2, 20);
  appState.score += basePoints + bonus;
  appState.stars += 1;

  if (appState.streak % 3 === 0) {
    appState.level += 1;
    updateFeedback(`Great job! Level up to ${appState.level}.`);
    speak(`Awesome! You are now level ${appState.level}`);
  } else {
    updateFeedback("Correct answer! Keep going!");
    speak("Correct!");
  }

  addHistory(true);
  unlockAchievements();
  saveProgress();
  renderStats();
  renderAchievements();
  renderHistory();
}

function handleWrongAnswer() {
  appState.streak = 0;
  appState.lives = Math.max(0, appState.lives - 1);
  appState.score = Math.max(0, appState.score - 4);
  updateFeedback(`Oops! Correct answer: ${appState.currentProblem.answer}`, true);
  speak(`Try again. The correct answer was ${appState.currentProblem.answer}`);
  addHistory(false);

  if (appState.lives === 0) {
    updateFeedback("Game over! Reset progress or keep practicing.", true);
    speak("Game over. Reset to start again.");
  }

  saveProgress();
  renderStats();
  renderHistory();
}

function handleSkip(reason) {
  updateFeedback(reason);
  appState.streak = 0;
  addHistory(null);
  generateNextProblem();
  renderStats();
  renderHistory();
}

function generateNextProblem() {
  const problem = createProblem(appState.gameMode, appState.difficulty, appState.level);
  appState.currentProblem = problem;
  elements.problemText.textContent = `${problem.left} ${problem.symbol} ${problem.right} = ?`;
  setAnswer(null);
  restartRoundTimer();
}

function createProblem(mode, difficulty, level) {
  const operation = pickOperation(mode);
  const ranges = {
    easy: { max: 10 },
    medium: { max: 20 + level },
    hard: { max: 40 + level * 2 },
  };

  const bounds = ranges[difficulty] || ranges.easy;
  let left = randomInt(0, bounds.max);
  let right = randomInt(0, bounds.max);
  let answer = 0;
  let symbol = "+";

  switch (operation) {
    case "addition":
      symbol = "+";
      answer = randomInt(0, 10);
      left = randomInt(0, answer);
      right = answer - left;
      break;
    case "subtraction":
      symbol = "-";
      answer = randomInt(0, 10);
      right = randomInt(0, bounds.max);
      left = right + answer;
      break;
    case "multiplication":
      symbol = "x";
      answer = randomInt(0, 10);
      if (answer === 0) {
        left = 0;
        right = randomInt(0, 10);
      } else {
        const factors = getFactorPairs(answer);
        const pair = factors[randomInt(0, factors.length - 1)];
        left = pair[0];
        right = pair[1];
      }
      break;
    case "division": {
      symbol = "/";
      answer = randomInt(0, 10);
      if (answer === 0) {
        right = randomInt(1, 10);
        left = 0;
      } else {
        right = randomInt(1, Math.min(10, bounds.max));
        left = right * answer;
      }
      break;
    }
    default:
      answer = left + right;
      symbol = "+";
  }

  return { left, right, answer, symbol, operation };
}

function getFactorPairs(value) {
  const factors = [];
  for (let i = 1; i <= value; i += 1) {
    if (value % i === 0) {
      factors.push([i, value / i]);
    }
  }
  return factors.length ? factors : [[1, value]];
}

function pickOperation(mode) {
  if (mode !== "mixed") {
    return mode;
  }

  const operations = ["addition", "subtraction", "multiplication", "division"];
  return operations[randomInt(0, operations.length - 1)];
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function restartRoundTimer() {
  clearInterval(appState.timerId);
  appState.timeLeft = getRoundSeconds(appState.playStyle, appState.difficulty);
  refreshTimerDisplay();

  if (appState.playStyle === "practice") {
    elements.timerText.textContent = "No limit";
    return;
  }

  appState.timerId = setInterval(() => {
    appState.timeLeft -= 1;
    refreshTimerDisplay();
    if (appState.timeLeft <= 0) {
      clearInterval(appState.timerId);
      updateFeedback("Time's up! New challenge loaded.", true);
      speak("Time's up.");
      handleWrongAnswer();
      generateNextProblem();
    }
  }, 1000);
}

function getRoundSeconds(playStyle, difficulty) {
  if (playStyle === "speed") {
    return difficulty === "hard" ? 8 : difficulty === "medium" ? 10 : 12;
  }
  if (playStyle === "challenge") {
    return difficulty === "hard" ? 14 : difficulty === "medium" ? 18 : 22;
  }
  return 0;
}

function refreshTimerDisplay() {
  if (appState.playStyle === "practice") {
    elements.timerText.textContent = "No limit";
    return;
  }
  const value = typeof appState.timeLeft === "number" ? appState.timeLeft : getRoundSeconds(appState.playStyle, appState.difficulty);
  elements.timerText.textContent = `${value}s`;
}

function unlockAchievements() {
  if (appState.score >= 50) {
    appState.achievements.add("50 points explorer");
  }
  if (appState.score >= 150) {
    appState.achievements.add("Math hero");
  }
  if (appState.streak >= 5) {
    appState.achievements.add("Streak master");
  }
  if (appState.level >= 5) {
    appState.achievements.add("Level climber");
  }
  if (appState.stars >= 20) {
    appState.achievements.add("Star collector");
  }
}

function addHistory(correct) {
  if (!appState.currentProblem) {
    return;
  }
  const item = {
    prompt: `${appState.currentProblem.left} ${appState.currentProblem.symbol} ${appState.currentProblem.right}`,
    selected: appState.selectedAnswer,
    answer: appState.currentProblem.answer,
    correct,
    timestamp: new Date().toLocaleTimeString(),
  };
  appState.history.unshift(item);
  appState.history = appState.history.slice(0, 8);
}

function renderStats() {
  appState.bestScore = Math.max(appState.bestScore, appState.score);
  elements.scoreText.textContent = String(appState.score);
  elements.levelText.textContent = String(appState.level);
  elements.streakText.textContent = String(appState.streak);
  elements.livesText.textContent = String(appState.lives);
  elements.starsText.textContent = String(appState.stars);
  elements.bestScoreText.textContent = String(appState.bestScore);
}

function renderAchievements() {
  const list = elements.achievementList;
  list.innerHTML = "";
  const entries = Array.from(appState.achievements);
  if (!entries.length) {
    const item = document.createElement("li");
    item.textContent = "No achievements yet. Keep playing!";
    list.appendChild(item);
    return;
  }
  entries.forEach((label) => {
    const item = document.createElement("li");
    item.textContent = label;
    list.appendChild(item);
  });
}

function renderHistory() {
  const list = elements.historyList;
  list.innerHTML = "";
  if (!appState.history.length) {
    const item = document.createElement("li");
    item.textContent = "No attempts yet.";
    list.appendChild(item);
    return;
  }
  appState.history.forEach((entry) => {
    const item = document.createElement("li");
    const outcome = entry.correct === true ? "Correct" : entry.correct === false ? "Wrong" : "Skipped";
    const chosen = entry.selected === null ? "--" : entry.selected;
    item.textContent = `${entry.timestamp}: ${entry.prompt} | Your answer: ${chosen} | Expected: ${entry.answer} (${outcome})`;
    list.appendChild(item);
  });
}

function updateFeedback(message, isError = false) {
  elements.feedback.textContent = message;
  elements.feedback.classList.toggle("error", isError);
}

function speak(text) {
  if (!appState.voiceEnabled || !("speechSynthesis" in window)) {
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.pitch = 1.05;
  utterance.lang = "en-US";
  window.speechSynthesis.speak(utterance);
}

function saveProgress() {
  const data = {
    score: appState.score,
    level: appState.level,
    streak: appState.streak,
    lives: appState.lives,
    stars: appState.stars,
    bestScore: appState.bestScore,
    achievements: Array.from(appState.achievements),
    history: appState.history,
    gameMode: appState.gameMode,
    difficulty: appState.difficulty,
    playStyle: appState.playStyle,
    voiceEnabled: appState.voiceEnabled,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadProgress() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return;
  }

  try {
    const data = JSON.parse(raw);
    appState.score = data.score ?? 0;
    appState.level = data.level ?? 1;
    appState.streak = data.streak ?? 0;
    appState.lives = data.lives ?? 5;
    appState.stars = data.stars ?? 0;
    appState.bestScore = data.bestScore ?? 0;
    appState.achievements = new Set(data.achievements || []);
    appState.history = Array.isArray(data.history) ? data.history : [];
    appState.gameMode = data.gameMode || "mixed";
    appState.difficulty = data.difficulty || "easy";
    appState.playStyle = data.playStyle || "challenge";
    appState.voiceEnabled = data.voiceEnabled ?? true;
  } catch (_error) {
    localStorage.removeItem(STORAGE_KEY);
  }

  elements.modeSelect.value = appState.gameMode;
  elements.difficultySelect.value = appState.difficulty;
  elements.playStyleSelect.value = appState.playStyle;
  elements.voiceToggle.checked = appState.voiceEnabled;
}

function resetProgress() {
  appState.score = 0;
  appState.level = 1;
  appState.streak = 0;
  appState.lives = 5;
  appState.stars = 0;
  appState.history = [];
  appState.achievements = new Set();
  appState.bestScore = 0;
  setAnswer(null);
  saveProgress();
  renderStats();
  renderAchievements();
  renderHistory();
  generateNextProblem();
  updateFeedback("Progress reset. Ready for a new journey!");
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {
      // Ignore registration errors for environments where service workers are disabled.
    });
  }
}

window.addEventListener("beforeunload", () => {
  saveProgress();
  stopCamera();
  clearInterval(appState.timerId);
});

bootstrap();
