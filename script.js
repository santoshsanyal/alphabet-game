// A pool of child-friendly vivid colors for the letter balloons
const colors = [
    { bg: '#fb7185', dark: '#e11d48', shadow: '#9f1239' },
    { bg: '#38bdf8', dark: '#2563eb', shadow: '#1e40af' },
    { bg: '#facc15', dark: '#eab308', shadow: '#854d0e' },
    { bg: '#f472b6', dark: '#db2777', shadow: '#9d174d' },
    { bg: '#c084fc', dark: '#9333ea', shadow: '#6b21a8' },
    { bg: '#fb923c', dark: '#ea580c', shadow: '#9a3412' },
    { bg: '#2dd4bf', dark: '#0d9488', shadow: '#0f766e' }
];

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

let gameLetters = [];
let expectedIndex = 0;
let level = 1;
let streak = 0;
let roundStartedAt = Date.now();
let timerId = null;
let soundEnabled = true;
let audioContext = null;

const container = document.getElementById('letters-container');
const lettersLeftCount = document.getElementById('letters-left');
const levelCount = document.getElementById('level');
const streakCount = document.getElementById('streak');
const timerCount = document.getElementById('timer');
const nextLetter = document.getElementById('next-letter');
const progressTrack = document.getElementById('progress-track');
const feedback = document.getElementById('feedback');
const winMessage = document.getElementById('win-message');
const roundSummary = document.getElementById('round-summary');
const hintBtn = document.getElementById('hint-btn');
const soundBtn = document.getElementById('sound-btn');
const shuffleBtn = document.getElementById('shuffle-btn');
const nextRoundBtn = document.getElementById('next-round-btn');
const playAgainBtn = document.getElementById('play-again-btn');

function initGame(options = {}) {
    const resetLevel = options.resetLevel ?? false;

    if (resetLevel) {
        level = 1;
        streak = 0;
    }

    container.innerHTML = "";
    winMessage.classList.add('hidden');
    expectedIndex = 0;
    roundStartedAt = Date.now();
    updateTimer();
    startTimer();

    const letterCount = Math.min(4 + level, 10);
    const startIndex = Math.floor(Math.random() * (alphabet.length - letterCount));
    gameLetters = alphabet.slice(startIndex, startIndex + letterCount);

    renderProgress();
    updateStats();
    setFeedback(`Find ${gameLetters[expectedIndex]} first`);
    renderLetters(shuffle([...gameLetters]));
}

function renderLetters(letters) {
    container.innerHTML = "";

    letters.forEach(letter => {
        const button = document.createElement('button');
        button.classList.add('letter-card');
        button.setAttribute('aria-label', `Letter ${letter}`);
        button.dataset.letter = letter;
        button.type = 'button';

        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        button.style.setProperty('--balloon-color', randomColor.bg);
        button.style.setProperty('--balloon-dark', randomColor.dark);
        button.style.setProperty('--shadow-color', randomColor.shadow);
        button.style.setProperty('--float-delay', `${(Math.random() * -2.4).toFixed(2)}s`);
        button.style.setProperty('--string-tilt', `${Math.floor(Math.random() * 11) - 5}deg`);

        const letterText = document.createElement('span');
        letterText.className = 'letter-text';
        letterText.textContent = letter;
        button.appendChild(letterText);

        button.addEventListener('click', () => handleLetterClick(button, letter));
        container.appendChild(button);
    });
}

function handleLetterClick(button, clickedLetter) {
    if (button.disabled || winMessage.classList.contains('hidden') === false) return;

    const correctLetter = gameLetters[expectedIndex];
    speakLetter(clickedLetter);

    if (clickedLetter === correctLetter) {
        playPopSound();
        button.disabled = true;
        button.classList.add('popping');
        popBurst(button);

        setTimeout(() => {
            button.classList.add('removed');
        }, 340);

        expectedIndex++;
        streak++;
        updateStats();
        renderProgress();

        if (expectedIndex === gameLetters.length) {
            finishRound();
        } else {
            setFeedback(`Pop! Now find ${gameLetters[expectedIndex]}`);
        }
    } else {
        playMissSound();
        streak = 0;
        updateStats();
        setFeedback(`Try ${correctLetter} next`, true);
        button.classList.add('shake');
        button.addEventListener('animationend', () => {
            button.classList.remove('shake');
        }, { once: true });
    }
}

function finishRound() {
    stopTimer();
    const seconds = elapsedSeconds();
    roundSummary.textContent = `Level ${level} complete in ${seconds}s with a ${streak} letter streak.`;
    setFeedback('Round complete!');
    winMessage.classList.remove('hidden');
    playWinSound();
    launchCelebration();
}

function renderProgress() {
    progressTrack.innerHTML = "";
    progressTrack.style.setProperty('--steps', gameLetters.length);

    gameLetters.forEach((letter, index) => {
        const dot = document.createElement('span');
        dot.className = 'progress-dot';
        dot.setAttribute('aria-label', `${letter} ${index < expectedIndex ? 'complete' : 'waiting'}`);
        if (index < expectedIndex) dot.classList.add('complete');
        progressTrack.appendChild(dot);
    });
}

function updateStats() {
    const lettersLeft = gameLetters.length - expectedIndex;
    levelCount.textContent = level;
    lettersLeftCount.textContent = lettersLeft;
    streakCount.textContent = streak;
    nextLetter.textContent = gameLetters[expectedIndex] || '✓';
}

function setFeedback(message, isMiss = false) {
    feedback.textContent = message;
    feedback.classList.toggle('miss', isMiss);
}

function showHint() {
    const correctLetter = gameLetters[expectedIndex];
    const target = Array.from(container.querySelectorAll('.letter-card'))
        .find(button => button.dataset.letter === correctLetter && !button.disabled);

    if (!target) return;

    target.classList.add('hint');
    setFeedback(`${correctLetter} is glowing`);
    playHintSound();
    speakLetter(correctLetter);

    setTimeout(() => target.classList.remove('hint'), 950);
}

function shuffleVisibleLetters() {
    const activeLetters = Array.from(container.querySelectorAll('.letter-card'))
        .filter(button => !button.disabled)
        .map(button => button.dataset.letter);

    renderLetters(shuffle(activeLetters));
    setFeedback('Letters shuffled');
    playHintSound();
}

function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}

function popBurst(button) {
    const gameBox = document.querySelector('.game-container').getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const centerX = buttonBox.left + buttonBox.width / 2 - gameBox.left;
    const centerY = buttonBox.top + buttonBox.height / 2 - gameBox.top;
    const bitColor = button.style.getPropertyValue('--balloon-color') || '#22c55e';

    for (let i = 0; i < 12; i++) {
        const bit = document.createElement('span');
        const angle = (Math.PI * 2 * i) / 12;
        const distance = 46 + Math.random() * 26;

        bit.className = 'pop-bit';
        bit.style.backgroundColor = bitColor;
        bit.style.left = `${centerX}px`;
        bit.style.top = `${centerY}px`;
        bit.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
        bit.style.setProperty('--y', `${Math.sin(angle) * distance}px`);
        bit.style.setProperty('--rotate', `${Math.floor(Math.random() * 180)}deg`);
        document.querySelector('.game-container').appendChild(bit);
        bit.addEventListener('animationend', () => bit.remove(), { once: true });
    }
}

function sparkle(button) {
    const gameBox = document.querySelector('.game-container').getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const centerX = buttonBox.left + buttonBox.width / 2 - gameBox.left;
    const centerY = buttonBox.top + buttonBox.height / 2 - gameBox.top;

    for (let i = 0; i < 6; i++) {
        const spark = document.createElement('span');
        spark.className = 'spark';
        spark.textContent = '★';
        spark.style.left = `${centerX}px`;
        spark.style.top = `${centerY}px`;
        spark.style.setProperty('--x', `${Math.cos(i) * 58}px`);
        spark.style.setProperty('--y', `${Math.sin(i) * 48}px`);
        document.querySelector('.game-container').appendChild(spark);
        spark.addEventListener('animationend', () => spark.remove(), { once: true });
    }
}

function launchCelebration() {
    const liveButtons = Array.from(container.querySelectorAll('.letter-card'));
    liveButtons.forEach((button, index) => {
        setTimeout(() => sparkle(button), index * 70);
    });
}

function startTimer() {
    stopTimer();
    timerId = setInterval(updateTimer, 1000);
}

function stopTimer() {
    if (timerId) {
        clearInterval(timerId);
        timerId = null;
    }
}

function updateTimer() {
    timerCount.textContent = `${elapsedSeconds()}s`;
}

function elapsedSeconds() {
    return Math.floor((Date.now() - roundStartedAt) / 1000);
}

function getAudioContext() {
    if (!soundEnabled) return null;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    if (!audioContext) {
        audioContext = new AudioContextClass();
    }

    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }

    return audioContext;
}

function playTone(frequency, duration, type = 'sine', volume = 0.05, startDelay = 0) {
    const context = getAudioContext();
    if (!context) return;

    const startAt = context.currentTime + startDelay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.03);
}

function playNoiseBurst(duration = 0.12, volume = 0.1) {
    const context = getAudioContext();
    if (!context) return;

    const frameCount = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const now = context.currentTime;

    source.buffer = buffer;
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(650, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start(now);
    source.stop(now + duration);
}

function playPopSound() {
    playNoiseBurst(0.13, 0.11);
    playTone(620, 0.08, 'triangle', 0.04, 0.01);
    playTone(980, 0.08, 'sine', 0.035, 0.06);
}

function playMissSound() {
    playTone(220, 0.13, 'sawtooth', 0.035);
}

function playHintSound() {
    playTone(660, 0.08, 'sine', 0.035);
    playTone(880, 0.09, 'sine', 0.03, 0.08);
}

function playWinSound() {
    [523, 659, 784, 1046].forEach((frequency, index) => {
        playTone(frequency, 0.12, 'triangle', 0.04, index * 0.09);
    });
}

function speakLetter(text) {
    if (!soundEnabled || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
    const utter = new SpeechSynthesisUtterance(text.toUpperCase());
    utter.lang = 'en-US';
    utter.pitch = 1.15;
    utter.rate = 0.78;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
}

document.addEventListener('keydown', (e) => {
    const key = e.key.toUpperCase();

    if (key === '?') {
        showHint();
        return;
    }

    if (key.length === 1 && /[A-Z]/.test(key)) {
        const target = Array.from(container.querySelectorAll('.letter-card'))
            .find(button => button.dataset.letter === key && !button.disabled);

        if (target) {
            target.classList.add('keyboard-press');
            setTimeout(() => target.classList.remove('keyboard-press'), 120);
            handleLetterClick(target, key);
        }
    }
});

hintBtn.addEventListener('click', showHint);
shuffleBtn.addEventListener('click', shuffleVisibleLetters);
soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundBtn.textContent = soundEnabled ? 'Sound On' : 'Sound Off';
    soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    if (!soundEnabled && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
    }
});
nextRoundBtn.addEventListener('click', () => {
    level++;
    initGame();
});
playAgainBtn.addEventListener('click', () => initGame({ resetLevel: true }));

initGame({ resetLevel: true });
