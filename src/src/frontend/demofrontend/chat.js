const chatWindow = document.getElementById('chatWindow');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const chatSendBtn = document.getElementById('chatSendBtn');
const contextPanel = document.getElementById('contextPanel');
const quickButtons = document.querySelectorAll('.quick-question');
const API_BASE = 'http://localhost:5000';

let lastQuery = '';
let latestContext = [];

function appendMessage(author, text, type = 'assistant') {
    const message = document.createElement('div');
    message.className = `chat-message ${type}`;

    const authorEl = document.createElement('div');
    authorEl.className = 'message-author';
    authorEl.textContent = author;

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';
    bubble.textContent = text;

    message.appendChild(authorEl);
    message.appendChild(bubble);

    chatWindow.appendChild(message);
    chatWindow.scrollTop = chatWindow.scrollHeight;
}

function setLoadingState(isLoading) {
    chatSendBtn.disabled = isLoading;
    chatInput.disabled = isLoading;
    chatSendBtn.classList.toggle('loading', isLoading);
}

function renderContext(matches = []) {
    contextPanel.innerHTML = '';

    const title = document.createElement('h2');
    title.className = 'context-title';
    title.textContent = 'Latest matches';
    contextPanel.appendChild(title);

    if (!matches.length) {
        const empty = document.createElement('p');
        empty.className = 'context-empty';
        empty.textContent = 'No recent prescription matches. Upload or save a prescription first.';
        contextPanel.appendChild(empty);
        return;
    }

    matches.forEach((match) => {
        const card = document.createElement('div');
        card.className = 'context-card';

        const header = document.createElement('div');
        header.className = 'context-card-header';

        const docInfo = document.createElement('div');
        docInfo.className = 'context-doc-info';
        docInfo.textContent = `${match.doctor} • ${match.hospital}`;

        const score = document.createElement('span');
        score.className = 'context-score';
        score.textContent = `${(match.score * 100).toFixed(1)}%`;

        header.appendChild(docInfo);
        header.appendChild(score);

        const date = document.createElement('div');
        date.className = 'context-date';
        date.textContent = match.date ? new Date(match.date).toLocaleDateString() : 'Unknown date';

        const diagnosis = document.createElement('div');
        diagnosis.className = 'context-diagnosis';
        diagnosis.textContent = match.diagnosis || 'Diagnosis not available';

        const meds = document.createElement('ul');
        meds.className = 'context-medicines';
        if (Array.isArray(match.medicines) && match.medicines.length) {
            match.medicines.forEach((med) => {
                const item = document.createElement('li');
                if (typeof med === 'string') {
                    item.textContent = med;
                } else {
                    const name = med?.name || 'Unknown';
                    const dosage = med?.dosage || med?.instruction || med?.frequency || '';
                    item.textContent = dosage ? `${name} (${dosage})` : name;
                }
                meds.appendChild(item);
            });
        } else {
            const item = document.createElement('li');
            item.textContent = 'No medicines listed';
            meds.appendChild(item);
        }

        const snippet = document.createElement('p');
        snippet.className = 'context-snippet';
        snippet.textContent = match.page_content ? match.page_content.slice(0, 160) + '…' : 'No summary available.';

        card.appendChild(header);
        card.appendChild(date);
        card.appendChild(diagnosis);
        card.appendChild(meds);
        card.appendChild(snippet);
        contextPanel.appendChild(card);
    });
}

async function sendQuery(query) {
    appendMessage('You', query, 'user');
    setLoadingState(true);
    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ query }),
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        if (!data?.success) {
            throw new Error(data?.error || 'Chat failed');
        }

        appendMessage('AI Assistant', data.answer || 'I was unable to produce a response.', 'assistant');
        lastQuery = query;
        latestContext = Array.isArray(data.context) ? data.context : [];
        renderContext(latestContext);
    } catch (error) {
        console.error('Chat error:', error);
        appendMessage('AI Assistant', 'I could not process that query. Please try again later.', 'assistant');
    } finally {
        setLoadingState(false);
    }
}

chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = chatInput.value.trim();
    if (!value) {
        return;
    }
    chatInput.value = '';
    sendQuery(value);
});

quickButtons.forEach((button) => {
    button.addEventListener('click', () => {
        const question = button.getAttribute('data-question');
        if (question) {
            chatInput.value = question;
            chatInput.focus();
        }
    });
});

renderContext();
