// A pool of child-friendly vivid colors for the letter bubbles
const colors = [
    { bg: '#ef4444', shadow: '#991b1b' },
    { bg: '#3b82f6', shadow: '#1e40af' },
    { bg: '#eab308', shadow: '#854d0e' },
    { bg: '#ec4899', shadow: '#9d174d' },
    { bg: '#a855f7', shadow: '#6b21a8' },
    { bg: '#f97316', shadow: '#9a3412' },
    { bg: '#14b8a6', shadow: '#0f766e' }
];

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

let gameLetters = [];
let expectedIndex = 0;
let level = 1;
let streak = 0;
let roundStartedAt = Date.now();
let timerId = null;
let soundEnabled = true;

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
        button.textContent = letter;
        button.classList.add('letter-card');
        button.setAttribute('aria-label', `Letter ${letter}`);
        button.type = 'button';

        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        button.style.setProperty('--shadow-color', randomColor.shadow);
        button.style.backgroundColor = randomColor.bg;

        button.addEventListener('pointerdown', () => speakLetter(letter));
        button.addEventListener('click', () => handleLetterClick(button, letter));
        container.appendChild(button);
    });
}

function handleLetterClick(button, clickedLetter) {
    if (button.disabled || winMessage.classList.contains('hidden') === false) return;

    const correctLetter = gameLetters[expectedIndex];

    if (clickedLetter === correctLetter) {
        button.disabled = true;
        button.classList.add('correct-pop');
        sparkle(button);

        setTimeout(() => {
            button.classList.add('removed');
        }, 160);

        expectedIndex++;
        streak++;
        updateStats();
        renderProgress();
        speakMessage(clickedLetter + ' correct');

        if (expectedIndex === gameLetters.length) {
            finishRound();
        } else {
            setFeedback(`Great! Now find ${gameLetters[expectedIndex]}`);
        }
    } else {
        streak = 0;
        updateStats();
        setFeedback(`Try ${correctLetter} next`, true);
        button.classList.add('shake');
        button.addEventListener('animationend', () => {
            button.classList.remove('shake');
        }, { once: true });
        speakMessage('Try again');
    }
}

function finishRound() {
    stopTimer();
    const seconds = elapsedSeconds();
    roundSummary.textContent = `Level ${level} complete in ${seconds}s with a ${streak} letter streak.`;
    setFeedback('Round complete!');
    winMessage.classList.remove('hidden');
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
        .find(button => button.textContent === correctLetter && !button.disabled);

    if (!target) return;

    target.classList.add('hint');
    setFeedback(`${correctLetter} is glowing`);
    speakMessage(correctLetter);

    setTimeout(() => target.classList.remove('hint'), 950);
}

function shuffleVisibleLetters() {
    const activeLetters = Array.from(container.querySelectorAll('.letter-card'))
        .filter(button => !button.disabled)
        .map(button => button.textContent);

    renderLetters(shuffle(activeLetters));
    setFeedback('Letters shuffled');
}

function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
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

document.addEventListener('keydown', (e) => {
    const key = e.key.toUpperCase();

    if (key === '?') {
        showHint();
        return;
    }

    if (key.length === 1 && /[A-Z]/.test(key)) {
        const target = Array.from(container.querySelectorAll('.letter-card'))
            .find(button => button.textContent === key && !button.disabled);

        if (target) {
            target.classList.add('keyboard-press');
            setTimeout(() => target.classList.remove('keyboard-press'), 120);
            handleLetterClick(target, key);
        }
    }
});

function speakLetter(text) {
    if (!soundEnabled || !('speechSynthesis' in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
}

function speakMessage(text) {
    speakLetter(text);
}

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
