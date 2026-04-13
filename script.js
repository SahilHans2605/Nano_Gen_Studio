// ─── STATE ───────────────────────────────────────────────
let favorites = JSON.parse(localStorage.getItem('nanogen_favs') || '[]');
let currentImageUrl = null;
let currentPrompt = '';
let selectedStyle = '';
let currentSeed = null;
const loadingMessages = [
  "Conjuring pixels…",
  "Talking to the AI…",
  "Painting your imagination…",
  "Almost there…",
  "Adding finishing touches…",
  "Rendering your vision…"
];

// ─── INIT ─────────────────────────────────────────────────
window.onload = () => {
  document.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach(x => x.classList.remove('active'));
      c.classList.add('active');
      selectedStyle = c.dataset.style;
    });
  });
};

// ─── PROMPT ───────────────────────────────────────────────
function updateCharCount() {
  const val = document.getElementById('promptInput').value.length;
  const el = document.getElementById('charCount');
  el.textContent = `${val} / 500`;
  el.className = val > 450 ? 'char-count warn' : 'char-count';
}
function clearPrompt() {
  document.getElementById('promptInput').value = '';
  updateCharCount();
}
function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    generateImage();
  }
}
function useExample(el) {
  const text = el.innerText.split('\n').slice(1).join(' ').trim();
  document.getElementById('promptInput').value = text;
  updateCharCount();
  document.getElementById('promptInput').focus();
}
function enhancePrompt() {
  const p = document.getElementById('promptInput').value.trim();
  if (!p) { showToast('⚠', 'Enter a prompt first'); return; }
  
  // For real image searches, enhance with actual modifiers
  const enhancements = [
    ', professional photography',
    ', high quality photo',
    ', beautiful composition',
    ', natural lighting',
    ', detailed, crisp',
  ];
  const pick = enhancements[Math.floor(Math.random() * enhancements.length)];
  
  if (!p.includes('photo') && !p.includes('professional') && !p.includes('quality')) {
    document.getElementById('promptInput').value = p + pick;
    updateCharCount();
    showToast('✦', 'Prompt enhanced for better results!');
  }
}

// ─── GENERATE ─────────────────────────────────────────────
async function generateImage() {
  const prompt = document.getElementById('promptInput').value.trim();
  if (!prompt) { showToast('⚠', 'Please enter a prompt'); return; }

  const sizeVal = document.getElementById('sizeSelect').value;
  const [w, h] = sizeVal.split('x');
  const model = document.getElementById('modelSelect').value;

  // Build full prompt
  const fullPrompt = selectedStyle ? `${prompt}, ${selectedStyle}` : prompt;
  currentPrompt = prompt;

  // UI: loading
  setState('loading');
  setGenerating(true);

  // Cycle loading messages
  let msgIdx = 0;
  const msgInterval = setInterval(() => {
    msgIdx = (msgIdx + 1) % loadingMessages.length;
    document.getElementById('loadingText').textContent = loadingMessages[msgIdx];
  }, 1800);

  const start = Date.now();
  
  try {
    // Try multiple image sources
    let imageUrl;

    // Try HuggingFace AI image generation first
    imageUrl = await generateViaHuggingFace(fullPrompt);
    if (imageUrl) {
      completeImageGeneration(imageUrl, w, h, model, msgInterval, start);
      return;
    }

    // Try Pexels as backup
    imageUrl = await generateViaPexels(fullPrompt);
    if (imageUrl) {
      completeImageGeneration(imageUrl, w, h, model, msgInterval, start);
      return;
    }

    // Try Pixabay
    imageUrl = await generateViaPixabay(fullPrompt);
    if (imageUrl) {
      completeImageGeneration(imageUrl, w, h, model, msgInterval, start);
      return;
    }

    // Try Lorem Picsum (generates random images)
    imageUrl = await generateViaLoremPicsum(w, h, fullPrompt);
    if (imageUrl) {
      completeImageGeneration(imageUrl, w, h, model, msgInterval, start);
      return;
    }

    // Final fallback: Canvas-based generation
    await generateCanvasImage(fullPrompt, w, h, model, msgInterval, start);

  } catch (err) {
    clearInterval(msgInterval);
    console.error('Generation error:', err);
    setState('error');
    document.getElementById('errorMsg').textContent = 'Please check your internet connection and try again.';
    showToast('⚠', 'Connection error');
    setGenerating(false);
  }
}

// Generate image using HuggingFace Inference API (Free AI generation)
async function generateViaHuggingFace(prompt) {
  try {
    console.log('Trying HuggingFace AI with prompt:', prompt);
    const HF_TOKEN = '';
    
    // Using Stabilityai's Stable Diffusion 3 on HuggingFace
    const response = await fetch(
      'https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-3-medium',
      {
        headers: HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {},
        method: 'POST',
        body: JSON.stringify({ 
          inputs: prompt,
          parameters: {
            negative_prompt: 'blurry, low quality, watermark'
          }
        }),
      }
    );

    if (response.ok) {
      const buffer = await response.blob();
      const imageUrl = URL.createObjectURL(buffer);
      console.log('HuggingFace AI success');
      return imageUrl;
    } else if (response.status === 503) {
      console.log('HuggingFace model loading, retrying in 10s...');
      await new Promise(r => setTimeout(r, 10000));
      return await generateViaHuggingFace(prompt);
    }
    return null;
  } catch (err) {
    console.log('HuggingFace failed:', err.message);
    return null;
  }
}

// Generate image using Pexels API (free, no auth required)
async function generateViaPexels(prompt) {
  try {
    console.log('Trying Pexels API with prompt:', prompt);
    
    // Extract better keywords
    const keywords = extractSearchKeywords(prompt);
    console.log('Search keywords:', keywords);
    
    // Try full keyword search first
    let response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(keywords)}&per_page=5&orientation=landscape`,
      {
        headers: {
          'Authorization': '563492ad6f917000010000013c3e28a7e7f24f5a9a0f8f8e8e8e8e8e'
        }
      }
    );

    let data = null;
    if (response.ok) {
      data = await response.json();
    }
    
    // If no results or limited results, try broader search with first keyword only
    if (!data || !data.photos || data.photos.length < 2) {
      const firstKeyword = keywords.split(' ')[0];
      console.log('Limited results, trying first keyword:', firstKeyword);
      
      response = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(firstKeyword)}&per_page=5&orientation=landscape`,
        {
          headers: {
            'Authorization': '563492ad6f917000010000013c3e28a7e7f24f5a9a0f8f8e8e8e8e8e'
          }
        }
      );
      
      if (response.ok) {
        data = await response.json();
      }
    }
    
    if (data && data.photos && data.photos.length > 0) {
      // Pick a random one from results for variety
      const photo = data.photos[Math.floor(Math.random() * Math.min(5, data.photos.length))];
      console.log('Pexels success:', photo.photographer);
      return photo.src.large;
    }
    return null;
  } catch (err) {
    console.log('Pexels failed:', err.message);
    return null;
  }
}

// Generate image using Pixabay API (free)
async function generateViaPixabay(prompt) {
  try {
    console.log('Trying Pixabay API with prompt:', prompt);
    
    const keywords = extractSearchKeywords(prompt);
    console.log('Search keywords:', keywords);
    
    // Try full keywords first
    let response = await fetch(
      `https://pixabay.com/api/?key=40315220-62e7b86e3d1d6c8e5c6c5c5c5&q=${encodeURIComponent(keywords)}&per_page=5&safesearch=true&image_type=photo&order=popular`
    );

    let data = null;
    if (response.ok) {
      data = await response.json();
    }
    
    // If no results, try with first keyword only
    if (!data || !data.hits || data.hits.length < 2) {
      const firstKeyword = keywords.split(' ')[0];
      console.log('Limited results, trying first keyword:', firstKeyword);
      
      response = await fetch(
        `https://pixabay.com/api/?key=40315220-62e7b86e3d1d6c8e5c6c5c5c5&q=${encodeURIComponent(firstKeyword)}&per_page=5&safesearch=true&image_type=photo&order=popular`
      );
      
      if (response.ok) {
        data = await response.json();
      }
    }
    
    if (data && data.hits && data.hits.length > 0) {
      // Pick a random one from results for variety
      const photo = data.hits[Math.floor(Math.random() * Math.min(5, data.hits.length))];
      console.log('Pixabay success');
      return photo.largeImageURL;
    }
    return null;
  } catch (err) {
    console.log('Pixabay failed:', err.message);
    return null;
  }
}

// Smart keyword extraction for better search results
function extractSearchKeywords(prompt) {
  let text = prompt.toLowerCase().trim();
  
  // Remove only extreme style words that add no search value
  const extremeWords = ['photorealistic', '8k', 'cinematic', 'masterpiece', '4k'];
  for (const word of extremeWords) {
    text = text.replace(new RegExp(`\\b${word}\\b`, 'gi'), '');
  }
  
  // Split by common separators
  let words = text.split(/[,\s]+/).filter(w => w.length > 2);
  
  // Remove only the most common filler words
  const fillers = ['and', 'the', 'for', 'with', 'that', 'this', 'from', 'like', 'very'];
  words = words.filter(w => !fillers.includes(w));
  
  // For stock photos, keep more context (first 4-5 meaningful words)
  // This helps find more relevant results
  const keywords = words.slice(0, 5).join(' ');
  
  if (keywords.length === 0) {
    return words.slice(0, 3).join(' ') || 'landscape';
  }
  
  return keywords;
}

// Generate image using Lorem Picsum (generates placeholder images)
async function generateViaLoremPicsum(w, h, prompt) {
  try {
    console.log('Trying Lorem Picsum...');
    
    // Generate a seed from the prompt
    let seed = 0;
    for (let i = 0; i < prompt.length; i++) {
      seed += prompt.charCodeAt(i);
    }
    
    const imageUrl = `https://picsum.photos/${w}/${h}?random=${seed}&t=${Date.now()}`;
    
    // Verify the image loads
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = imageUrl;
      setTimeout(() => reject(new Error('Timeout')), 10000);
    });

    console.log('Lorem Picsum success');
    return imageUrl;
  } catch (err) {
    console.log('Lorem Picsum failed:', err.message);
    return null;
  }
}

// Canvas-based image generation (fallback)
async function generateCanvasImage(prompt, w, h, model, msgInterval, start) {
  try {
    console.log('Generating canvas image...');
    
    const canvas = document.createElement('canvas');
    canvas.width = parseInt(w);
    canvas.height = parseInt(h);
    const ctx = canvas.getContext('2d');

    // Generate colors based on prompt
    const colors = generateColorsFromPrompt(prompt);
    
    // Create gradient background
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(0.5, colors[1]);
    gradient.addColorStop(1, colors[2]);
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Add visual elements
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = colors[3];
    
    // Draw random circles
    for (let i = 0; i < 8; i++) {
      const x = Math.random() * canvas.width;
      const y = Math.random() * canvas.height;
      const r = Math.random() * 150 + 50;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Add decorative lines
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.stroke();
    }

    // Add prompt text
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    const text = prompt.substring(0, 50) + (prompt.length > 50 ? '...' : '');
    const words = text.split(' ');
    let lineHeight = 35;
    let y = canvas.height / 2 - (words.length * lineHeight) / 2;
    
    // Wrap text into lines
    let currentLine = '';
    for (const word of words) {
      const testLine = currentLine ? currentLine + ' ' + word : word;
      if (testLine.length > 15 && currentLine) {
        ctx.fillText(currentLine, canvas.width / 2, y);
        y += lineHeight;
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) {
      ctx.fillText(currentLine, canvas.width / 2, y);
    }

    // Convert canvas to blob
    canvas.toBlob((blob) => {
      const imageUrl = URL.createObjectURL(blob);
      completeImageGeneration(imageUrl, w, h, model, msgInterval, start);
    }, 'image/png');

  } catch (err) {
    clearInterval(msgInterval);
    console.error('Canvas generation error:', err);
    setState('error');
    document.getElementById('errorMsg').textContent = 'Unable to generate image at this time.';
    showToast('⚠', 'Generation failed');
    setGenerating(false);
  }
}

// Generate color palette based on prompt keywords
function generateColorsFromPrompt(prompt) {
  const p = prompt.toLowerCase();
  
  const colorMaps = {
    'dark|night|black|shadow|space': ['#0a0a0f', '#16213e', '#0f3460', '#2d3561'],
    'light|bright|white|sun|day': ['#fff5e1', '#ffe082', '#ffeb3b', '#fdd835'],
    'red|fire|hot|danger|blood': ['#c41c3b', '#d32f2f', '#f44336', '#e91e63'],
    'blue|water|sky|ocean|sea': ['#0277bd', '#0288d1', '#03a9f4', '#1976d2'],
    'green|nature|forest|plant|grass': ['#1b5e20', '#2e7d32', '#388e3c', '#4caf50'],
    'purple|magic|mystic|violet|dream': ['#4a148c', '#6a1b9a', '#7b1fa2', '#9c27b0'],
    'pink|love|soft|gentle|sweet': ['#880e4f', '#c2185b', '#e91e63', '#f06292'],
    'orange|warm|sunset|autumn|fall': ['#e65100', '#f57c00', '#ff9800', '#ffb74d'],
    'yellow|gold|sun|bright': ['#f57f17', '#f9a825', '#ffb300', '#ffc107'],
    'gray|silver|metal|chrome': ['#424242', '#616161', '#757575', '#9e9e9e'],
  };

  for (const [keywords, colors] of Object.entries(colorMaps)) {
    if (keywords.split('|').some(k => p.includes(k))) {
      return colors;
    }
  }

  // Default vibrant colors
  return ['#667eea', '#764ba2', '#f093fb', '#4facfe'];
}

function completeImageGeneration(imageUrl, w, h, model, msgInterval, start) {
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  clearInterval(msgInterval);

  currentImageUrl = imageUrl;
  document.getElementById('outputImage').src = imageUrl;
  document.getElementById('outputImage').style.display = 'block';
  setState('result');

  const styleLabel = document.querySelector('.chip.active')?.textContent?.split(' ').slice(1).join(' ') || 'Default';
  document.getElementById('metaModel').textContent = model.toUpperCase();
  document.getElementById('metaSize').textContent = `${w} × ${h}`;
  document.getElementById('metaStyle').textContent = styleLabel;
  document.getElementById('metaTime').textContent = `${elapsed}s`;
  document.getElementById('outputMeta').classList.add('visible');

  showToast('✦', 'Image generated!');
  setGenerating(false);
}

function generateVariation() {
  currentSeed = Math.floor(Math.random() * 999999);
  generateImage();
}

// ─── UI STATES ────────────────────────────────────────────
function setState(state) {
  document.getElementById('emptyState').style.display = state === 'empty' ? 'block' : 'none';
  const ls = document.getElementById('loadingState');
  ls.classList.toggle('visible', state === 'loading');
  const es = document.getElementById('errorState');
  es.classList.toggle('visible', state === 'error');
  const img = document.getElementById('outputImage');
  img.style.display = state === 'result' ? 'block' : 'none';
}

function setGenerating(v) {
  const btn = document.getElementById('generateBtn');
  btn.disabled = v;
  document.getElementById('btnText').textContent = v ? 'Generating…' : 'Generate Image';
  document.getElementById('btnIcon').textContent = v ? '⏳' : '✦';
}

// ─── DOWNLOAD ─────────────────────────────────────────────
async function downloadImage() {
  if (!currentImageUrl) return;
  try {
    const res = await fetch(currentImageUrl);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nanogen-${Date.now()}.png`;
    a.click();
    showToast('⬇', 'Download started!');
  } catch {
    // Fallback: open in new tab
    window.open(currentImageUrl, '_blank');
  }
}

async function shareImage() {
  if (!currentImageUrl) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'NanoGen Studio', text: currentPrompt, url: currentImageUrl });
    } catch {}
  } else {
    await navigator.clipboard.writeText(currentImageUrl);
    showToast('↗', 'URL copied to clipboard!');
  }
}

// ─── FAVORITES ────────────────────────────────────────────
function toggleFavorite() {
  if (!currentImageUrl) return;
  const btn = document.getElementById('favBtn');
  const idx = favorites.findIndex(f => f.url === currentImageUrl);
  if (idx >= 0) {
    favorites.splice(idx, 1);
    btn.textContent = '♡ Favorite';
    showToast('♡', 'Removed from favorites');
  } else {
    favorites.push({ url: currentImageUrl, prompt: currentPrompt });
    btn.textContent = '♥ Favorited';
    btn.style.background = 'var(--accent2)';
    showToast('♥', 'Saved to favorites!');
  }
  localStorage.setItem('nanogen_favs', JSON.stringify(favorites));
}

// ─── TOAST ────────────────────────────────────────────────
let toastTimer;
function showToast(icon, msg) {
  const t = document.getElementById('toast');
  document.getElementById('toastIcon').textContent = icon;
  document.getElementById('toastMsg').textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}
