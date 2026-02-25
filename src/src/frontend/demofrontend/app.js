const prescriptions = [];
const seenIds = new Set();
const ANALYSIS_STORAGE_KEY = 'currentPrescriptionAnalysis';

function renderPrescriptions() {
    const grid = document.getElementById('prescriptionsGrid');
    if (prescriptions.length === 0) {
        grid.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
                <h3 class="empty-title">No prescriptions uploaded yet</h3>
                <p class="empty-subtitle">Upload your first prescription to get started</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = prescriptions.map((p, index) => `
        <div class="prescription-card" data-index="${index}">
            <div class="prescription-content">
                <div class="prescription-thumbnail">
                    <img src="${p.thumbnail || ''}" alt="prescription" style="width:100%; height:100%; object-fit:cover; border-radius:8px;">
                </div>
                <div class="prescription-info">
                    <div class="hospital-name">${p.hospital}</div>
                    <div class="doctor-info">
                        <div class="doctor-name">${p.doctor}</div>
                        <div class="doctor-specialty">${p.specialty}</div>
                    </div>
                </div>
            </div>
            <button class="analyze-button" data-index="${index}">View Analysis</button>
        </div>
    `).join('');

    grid.querySelectorAll('.prescription-card').forEach(card => {
        card.addEventListener('click', () => {
            const index = Number(card.getAttribute('data-index'));
            const item = prescriptions[index];
            if (item?.original) {
                openImageViewer(item.original);
            }
        });
    });

    grid.querySelectorAll('.analyze-button').forEach(button => {
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            const index = Number(button.getAttribute('data-index'));
            const item = prescriptions[index];
            if (item) {
                viewAnalysis(item);
            }
        });
    });
}

const uploadCard = document.getElementById('uploadCard');
const fileInput = document.getElementById('fileInput');
const imageViewer = document.getElementById('imageViewer');
const imageViewerImage = document.getElementById('imageViewerImage');
const imageViewerClose = document.getElementById('imageViewerClose');

function openImageViewer(url) {
    imageViewerImage.src = url;
    imageViewer.classList.add('active');
}

function closeImageViewer() {
    imageViewer.classList.remove('active');
    imageViewerImage.src = '';
}

uploadCard.addEventListener('click', (e) => {
    if (e.target.classList.contains('upload-button')) return;
    fileInput.click();
});

uploadCard.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadCard.classList.add('dragover');
});

uploadCard.addEventListener('dragleave', (e) => {
    e.preventDefault();
    uploadCard.classList.remove('dragover');
});

uploadCard.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadCard.classList.remove('dragover');
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
});

fileInput.addEventListener('change', (e) => {
    handleFiles(Array.from(e.target.files));
});

imageViewerClose.addEventListener('click', closeImageViewer);

imageViewer.addEventListener('click', (e) => {
    if (e.target === imageViewer) {
        closeImageViewer();
    }
});

function handleFiles(files) {
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
    const maxSize = 10 * 1024 * 1024;
    files.forEach(file => {
        if (!validTypes.includes(file.type)) {
            alert(`${file.name} is not a valid file type.`);
            return;
        }
        if (file.size > maxSize) {
            alert(`${file.name} is too large.`);
            return;
        }
        uploadFile(file);
    });
}

async function uploadFile(file) {
    console.log(`Uploading ${file.name}...`);

    const formData = new FormData();
    formData.append('prescription', file);

    try {
        const response = await fetch('http://localhost:5000/analyze', {
            method: 'POST',
            body: formData,
            headers: {}
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        let data;
        try {
            data = await response.json();
        } catch {
            data = { summary: {}, success: false };
        }

        const cloudUrl = data.cloudinaryUrl;
        const preview = cloudUrl || URL.createObjectURL(file);

        const now = Date.now();
        const record = {
            hospital: data.summary?.hospital || data.metadata?.hospital || 'Unknown',
            doctor: data.summary?.doctor || data.metadata?.doctor_name || 'Unknown',
            specialty: data.summary?.specialty || 'Unknown',
            thumbnail: preview,
            original: cloudUrl || preview,
            cloudinaryUrl: cloudUrl || '',
            summary: data.summary || {},
            metadata: data.metadata || {},
            page_content: data.page_content || '',
            sourceFileName: data.sourceFileName || data.summary?.source_file || file.name,
            pineconeRecordId: data.pineconeRecordId || null,
            rawResponse: data,
            id: data.prescriptionId || `${Date.now()}-${file.name}`,
            createdAt: data.createdAt ? new Date(data.createdAt).getTime() : now,
        };

        if (!seenIds.has(record.id)) {
            seenIds.add(record.id);
            prescriptions.unshift(record);
        }

        renderPrescriptions();
        alert(`${file.name} uploaded successfully!`);
    } catch (err) {
        console.error('Upload failed:', err);
        alert('Failed to upload image. Please check console and backend.');
    }
}

function viewAnalysis(record) {
    try {
        sessionStorage.setItem(ANALYSIS_STORAGE_KEY, JSON.stringify(record));
        window.location.href = 'viewuploadedprescription.html';
    } catch (error) {
        console.error('Failed to cache analysis data:', error);
        alert('Unable to open analysis view. Please try again.');
    }
}

async function loadPrescriptions() {
    try {
        const response = await fetch('http://localhost:5000/prescriptions');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        if (!data?.success || !Array.isArray(data.prescriptions)) {
            throw new Error('Invalid response structure when loading prescriptions.');
        }

        data.prescriptions.forEach(item => {
            const id = `${item.id}`;
            if (seenIds.has(id)) {
                return;
            }
            seenIds.add(id);
            prescriptions.push({
                hospital: item.hospital || 'Unknown',
                doctor: item.doctor || item.summary?.doctor || item.metadata?.doctor_name || 'Unknown',
                specialty: item.specialty || item.summary?.specialty || 'Unknown',
                thumbnail: item.cloudinaryUrl || '',
                original: item.cloudinaryUrl || '',
                cloudinaryUrl: item.cloudinaryUrl || '',
                summary: item.summary || {},
                metadata: item.metadata || {},
                page_content: item.page_content || '',
                sourceFileName: item.sourceFileName || item.summary?.source_file || '',
                pineconeRecordId: item.pineconeRecordId || null,
                id,
                createdAt: item.createdAt ? new Date(item.createdAt).getTime() : Date.now(),
            });
        });

        prescriptions.sort((a, b) => {
            const aTime = a.createdAt || 0;
            const bTime = b.createdAt || 0;
            return bTime - aTime;
        });

        renderPrescriptions();
    } catch (error) {
        console.error('Failed to load prescriptions:', error);
        renderPrescriptions();
    }
}

loadPrescriptions();
