(() => {
  const STORAGE_KEY = 'cavia1_entries_v1';
  const CATEGORIES_KEY = 'cavia1_categories_v1';
  const DEFAULT_CATEGORIES = [
    'Vita',
    'Canzone / Film',
    'Amici',
    'Amore',
    'Ricordo',
    'Sfogo',
    'Idea',
    'Sollievo',
  ];
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let entries = loadJSON(STORAGE_KEY, []);
  let categories = loadJSON(CATEGORIES_KEY, DEFAULT_CATEGORIES);
  let currentFilter = 'all';
  let currentCategoryFilter = 'all';
  let currentMemoryIndex = 0;
  let pauseInterval = null;
  const freeSelectedCats = new Set();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  if (navigator.share) {
    document.getElementById('btn-share-md').classList.remove('hidden');
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : fallback;
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveEntries() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  function saveCategories() {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
  }

  // Giorno biologico: dalle 00:00 alle 04:59 conta ancora come la sera del giorno precedente
  function getLogicalDateISO(dateObj = new Date()) {
    const d = new Date(dateObj);
    if (d.getHours() < 5) {
      d.setDate(d.getDate() - 1);
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatTime(iso) {
    const d = new Date(iso);
    return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }

  function formatDayHeading(dateStr) {
    const today = getLogicalDateISO();
    if (dateStr === today) return 'Oggi';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function attachSpeech(btn, targetInput) {
    if (!SpeechRecognition) return;
    btn.classList.remove('hidden');
    btn.addEventListener('click', () => {
      const rec = new SpeechRecognition();
      rec.lang = 'it-IT';
      rec.interimResults = false;
      btn.classList.add('listening');
      btn.textContent = 'Ascolto...';
      rec.onresult = (ev) => {
        const transcript = ev.results[0][0].transcript;
        targetInput.value = targetInput.value
          ? `${targetInput.value.trim()} ${transcript}`
          : transcript;
      };
      rec.onerror = () => showToast('Dettatura non riuscita, usa il microfono della tastiera');
      rec.onend = () => {
        btn.classList.remove('listening');
        btn.textContent = 'Detta';
      };
      rec.start();
    });
  }

  // --- FREE QUICK BOX ---
  attachSpeech(document.getElementById('btn-free-mic'), document.getElementById('free-text'));

  function promptNewCategory(onAdded) {
    const name = prompt('Nome della nuova categoria (es. Citazione, Sport, Famiglia):');
    if (!name) return;
    const clean = name.trim();
    if (!clean) return;
    if (!categories.includes(clean)) {
      categories.push(clean);
      saveCategories();
    }
    if (onAdded) onAdded(clean);
    renderFreeCategories();
  }

  function renderFreeCategories() {
    const container = document.getElementById('free-categories');
    container.innerHTML = '';
    categories.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip ${freeSelectedCats.has(cat) ? 'active' : ''}`;
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        if (freeSelectedCats.has(cat)) freeSelectedCats.delete(cat);
        else freeSelectedCats.add(cat);
        renderFreeCategories();
      });
      container.appendChild(btn);
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'chip chip-add';
    addBtn.textContent = '+ Nuova';
    addBtn.addEventListener('click', () => {
      promptNewCategory((created) => freeSelectedCats.add(created));
    });
    container.appendChild(addBtn);
  }

  document.getElementById('btn-free-save').addEventListener('click', () => {
    const textarea = document.getElementById('free-text');
    const text = textarea.value.trim();
    if (!text) {
      showToast('Scrivi prima qualcosa nella pagina');
      return;
    }
    const remember = document.getElementById('free-remember').checked;
    const cats = Array.from(freeSelectedCats);
    const data = { testo: text };
    if (cats.length) data.categoria = cats.join(', ');
    if (remember) data.ricordamelo = true;

    entries.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'pensiero',
      date: getLogicalDateISO(),
      createdAt: new Date().toISOString(),
      data,
    });
    saveEntries();

    textarea.value = '';
    document.getElementById('free-remember').checked = false;
    freeSelectedCats.clear();
    renderFreeCategories();
    renderAll();
    showToast('Nota salvata');
  });

  // --- MEMORIES ---
  function getPositiveMemories() {
    return entries.filter(
      (e) =>
        (e.type === 'bello' && e.data.ricordamelo !== false) ||
        (e.type === 'pensiero' && e.data.ricordamelo !== false)
    );
  }

  function renderMemorySpotlight() {
    const box = document.getElementById('memory-spotlight');
    const memories = getPositiveMemories();
    if (!memories.length) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const mem = memories[currentMemoryIndex % memories.length];
    const text =
      mem.type === 'bello'
        ? [mem.data.cosa, mem.data.perche].filter(Boolean).join(' — ')
        : mem.data.testo;
    const cat = mem.data.categoria || mem.data.tag;
    const parts = [mem.type === 'bello' ? 'Sollievo' : 'Pensiero'];
    if (cat) parts.push(cat);
    parts.push(formatDayHeading(mem.date));

    document.getElementById('memory-spotlight-text').textContent = text || '';
    document.getElementById('memory-spotlight-meta').textContent = parts.join(', ');
  }

  function renderHeaderAndToday() {
    const now = new Date();
    const hour = now.getHours();
    let greet = 'Ciao';
    if (hour < 5) greet = 'Buona notte';
    else if (hour < 12) greet = 'Buongiorno';
    else if (hour < 18) greet = 'Buon pomeriggio';
    else greet = 'Buona sera';

    const logicalDate = getLogicalDateISO(now);
    const [y, m, d] = logicalDate.split('-').map(Number);
    const logicalDt = new Date(y, m - 1, d);
    const dateLabel = logicalDt.toLocaleDateString('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });

    document.getElementById('greeting').textContent = greet;
    document.getElementById('today-date').textContent =
      hour < 5 ? `${dateLabel}, notte` : dateLabel;

    const doneToday = new Set(entries.filter((e) => e.date === logicalDate).map((e) => e.type));

    ['mattina', 'pomeriggio', 'sera'].forEach((slot) => {
      const card = document.getElementById(`card-${slot}`);
      const pill = document.getElementById(`status-${slot}`);
      card.classList.remove('done', 'recommended');
      pill.classList.remove('done');

      if (doneToday.has(slot)) {
        card.classList.add('done');
        pill.classList.add('done');
        pill.textContent = 'Compilato';
      } else {
        pill.textContent = slot === 'sera' ? 'Fino alle 05:00' : 'Libero';
      }
    });

    const currentSlot = hour < 5 || hour >= 20 ? 'sera' : hour < 13 ? 'mattina' : 'pomeriggio';
    if (!doneToday.has(currentSlot)) {
      document.getElementById(`card-${currentSlot}`).classList.add('recommended');
    }

    renderMemorySpotlight();
  }

  // --- MODAL FORMS ---
  const TYPE_LABELS = {
    mattina: 'Inizio giornata',
    pomeriggio: 'Metà giornata',
    sera: 'Sera e notte',
    difficile: 'Momento difficile o impulso',
    bello: 'Sollievo o momento bello',
    pensiero: 'Pensiero o citazione',
  };

  function makeMicButton(targetInput) {
    if (!SpeechRecognition) return null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-mic hidden';
    btn.textContent = 'Detta';
    attachSpeech(btn, targetInput);
    return btn;
  }

  function buildTextField(label, name, placeholder, multiline = false) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const header = document.createElement('div');
    header.className = 'field-header';
    const lbl = document.createElement('label');
    lbl.className = 'field-label';
    lbl.textContent = label;
    header.appendChild(lbl);

    const input = document.createElement(multiline ? 'textarea' : 'input');
    input.name = name;
    input.placeholder = placeholder;
    input.className = multiline ? 'textarea-input' : 'text-input';
    if (!multiline) input.type = 'text';

    const mic = makeMicButton(input);
    if (mic) header.appendChild(mic);

    wrap.appendChild(header);
    wrap.appendChild(input);
    return wrap;
  }

  function buildChipField(label, name, options, multi = false, allowAdd = false) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const lbl = document.createElement('label');
    lbl.className = 'field-label';
    lbl.textContent = label;
    wrap.appendChild(lbl);

    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = name;
    wrap.appendChild(hidden);

    const group = document.createElement('div');
    group.className = 'chip-group';
    const selected = new Set();

    function renderChips(opts) {
      group.innerHTML = '';
      opts.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chip ${selected.has(opt) ? 'active' : ''}`;
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          if (multi) {
            if (selected.has(opt)) selected.delete(opt);
            else selected.add(opt);
          } else {
            if (selected.has(opt)) selected.clear();
            else {
              selected.clear();
              selected.add(opt);
            }
          }
          hidden.value = Array.from(selected).join(', ');
          renderChips(opts);
        });
        group.appendChild(btn);
      });

      if (allowAdd) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'chip chip-add';
        addBtn.textContent = '+ Nuova';
        addBtn.addEventListener('click', () => {
          promptNewCategory((created) => {
            selected.add(created);
            hidden.value = Array.from(selected).join(', ');
            renderChips(categories);
          });
        });
        group.appendChild(addBtn);
      }
    }

    renderChips(options);
    wrap.appendChild(group);
    return wrap;
  }

  function buildEnergyField() {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const lbl = document.createElement('label');
    lbl.className = 'field-label';
    lbl.textContent = 'Energia adesso (opzionale: 1 a terra, 5 carico)';
    wrap.appendChild(lbl);

    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = 'energia';
    wrap.appendChild(hidden);

    const row = document.createElement('div');
    row.className = 'energy-row';
    [1, 2, 3, 4, 5].forEach((n) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'energy-btn';
      btn.textContent = String(n);
      btn.addEventListener('click', () => {
        const wasActive = btn.classList.contains('active');
        row.querySelectorAll('.energy-btn').forEach((b) => b.classList.remove('active'));
        if (wasActive) {
          hidden.value = '';
        } else {
          btn.classList.add('active');
          hidden.value = String(n);
        }
      });
      row.appendChild(btn);
    });
    wrap.appendChild(row);
    return wrap;
  }

  function buildOptionalDrawer(title, fields) {
    const details = document.createElement('details');
    details.className = 'optional-details';
    const summary = document.createElement('summary');
    summary.textContent = title;
    const inner = document.createElement('div');
    inner.className = 'optional-fields';
    fields.forEach((f) => inner.appendChild(f));
    details.append(summary, inner);
    return details;
  }

  function buildPause60Widget() {
    const box = document.createElement('div');
    box.className = 'pause-box';
    box.innerHTML = `
      <div class="pause-cue">Se senti un impulso forte, fermati 60 secondi prima di decidere.</div>
      <div class="pause-timer" id="pause-timer">60s</div>
      <button type="button" class="btn btn--secondary" id="btn-start-pause">Avvia pausa 60 secondi</button>
    `;
    const btn = box.querySelector('#btn-start-pause');
    const display = box.querySelector('#pause-timer');
    const cue = box.querySelector('.pause-cue');

    btn.addEventListener('click', () => {
      clearInterval(pauseInterval);
      let left = 60;
      display.textContent = `${left}s`;
      btn.disabled = true;
      btn.textContent = 'Respira con calma...';
      cue.textContent = 'Inspira lento, espira lento. Non devi risolvere nulla adesso.';

      pauseInterval = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearInterval(pauseInterval);
          display.textContent = 'Fatto';
          cue.textContent = 'Hai attraversato l’onda. Ora scegli con calma un piccolo gesto gentile per te.';
          btn.disabled = false;
          btn.textContent = 'Ripeti 60 secondi';
        } else {
          display.textContent = `${left}s`;
        }
      }, 1000);
    });
    return box;
  }

  function openForm(type) {
    clearInterval(pauseInterval);
    document.getElementById('modal-title').textContent = TYPE_LABELS[type];
    const body = document.getElementById('modal-body');
    body.innerHTML = '';

    const form = document.createElement('form');
    form.className = 'modal-form';

    if (type === 'mattina') {
      form.appendChild(
        buildTextField(
          'Come parte la tua giornata? (scrivi libero)',
          'nota_libera',
          'Quello che hai in testa o che senti adesso...',
          true
        )
      );
      form.appendChild(buildEnergyField());
      form.appendChild(
        buildOptionalDrawer('+ Spunti rapidi opzionali (sveglia, una cosa bella oggi)', [
          buildTextField('A che ora ti sei svegliato?', 'sveglia', 'es. 09:30'),
          buildTextField(
            'Una cosa (anche piccola) che ti farebbe stare bene oggi',
            'cosa_bene',
            'es. una passeggiata, sentire un amico, leggere 10 minuti'
          ),
        ])
      );
    } else if (type === 'pomeriggio') {
      form.appendChild(
        buildTextField(
          'Come sta andando la giornata? (scrivi libero)',
          'nota_libera',
          'Come ti senti adesso, cosa hai fatto o cosa ti pesa...',
          true
        )
      );
      form.appendChild(
        buildChipField('Umore al volo (opzionale)', 'stato', [
          'Annoiato',
          'Scarico',
          'Agitato',
          'Sereno',
          'Carico',
          'Sazio',
        ])
      );
      form.appendChild(
        buildOptionalDrawer('+ Spunti opzionali (voglia letto o schermi, persone)', [
          buildChipField('Voglia di buttarti a letto o schermi?', 'voglia_letto', ['Sì', 'Un po’', 'No']),
          buildTextField('Se sì, cosa l’ha scatenata?', 'trigger', 'es. stanchezza, noia, fame'),
          buildTextField('Qualcuno che ti farebbe piacere sentire?', 'persona', 'Anche solo un pensiero'),
        ])
      );
    } else if (type === 'sera') {
      form.appendChild(
        buildTextField(
          'Com’è andata oggi e come ti senti prima di dormire?',
          'nota_libera',
          'Scrivi liberamente, anche alle 3 di notte: conta ancora come la tua sera',
          true
        )
      );
      form.appendChild(
        buildTextField(
          'Una cosa oggi (anche minuscola) che ti ha dato sollievo',
          'sollievo',
          'Opzionale: anche un ricordo o una risata'
        )
      );
      form.appendChild(
        buildOptionalDrawer('+ Spunti opzionali (impulsi, telefono)', [
          buildChipField(
            'Senti arrivare un impulso che vorresti evitare?',
            'impulso',
            ['Nessuno', 'Scroll infinito', 'Rimandare', 'Messaggio impulsivo', 'Abitudine da cambiare'],
            true
          ),
          buildTextField(
            'Piano telefono prima di dormire',
            'piano_telefono',
            'es. in carica lontano dal letto'
          ),
        ])
      );
    } else if (type === 'difficile') {
      form.appendChild(buildPause60Widget());

      const memories = getPositiveMemories();
      if (memories.length) {
        const mem = memories[Math.floor(Math.random() * memories.length)];
        const memDiv = document.createElement('div');
        memDiv.className = 'cream-band';
        const txt =
          mem.type === 'bello'
            ? [mem.data.cosa, mem.data.perche].filter(Boolean).join(' — ')
            : mem.data.testo;
        memDiv.innerHTML = `<div class="cream-label">Ricordati di questo tuo momento</div><p class="cream-quote"></p>`;
        memDiv.querySelector('.cream-quote').textContent = txt;
        form.appendChild(memDiv);
      }

      form.appendChild(
        buildTextField(
          'Sfogati liberamente (zero giudizio)',
          'contesto',
          'Cosa sta succedendo o cosa senti adesso...',
          true
        )
      );
      form.appendChild(
        buildChipField(
          'Trigger (opzionale)',
          'trigger',
          ['Noia', 'Solitudine', 'Colpo esterno', 'Stanchezza', 'Ora tarda / A letto', 'Senso di colpa', 'Stress'],
          true
        )
      );
      form.appendChild(
        buildTextField(
          'Cosa ti darebbe anche solo un 10% di sollievo adesso?',
          'sollievo_10',
          'Opzionale'
        )
      );
    } else if (type === 'bello') {
      form.appendChild(
        buildTextField('Cosa è successo o cosa hai ricordato?', 'cosa', 'Descrivilo al volo...', true)
      );
      form.appendChild(
        buildTextField('Cosa esattamente ti ha fatto stare bene?', 'perche', 'es. sentirmi parte di un gruppo, ricordare')
      );
      form.appendChild(buildChipField('Categoria (opzionale)', 'categoria', categories, true, true));
      const cbWrap = document.createElement('label');
      cbWrap.className = 'checkbox-row';
      cbWrap.innerHTML = `<input type="checkbox" name="ricordamelo" checked /> <span>Mostrami questo ricordo quando sono giù</span>`;
      form.appendChild(cbWrap);
    } else if (type === 'pensiero') {
      form.appendChild(
        buildTextField(
          'Pensiero, citazione, storia o riflessione',
          'testo',
          'Scrivi tutto quello che vuoi ricordare...',
          true
        )
      );
      form.appendChild(buildChipField('Categorie (puoi crearne di nuove)', 'categoria', categories, true, true));
      const cbWrap = document.createElement('label');
      cbWrap.className = 'checkbox-row';
      cbWrap.innerHTML = `<input type="checkbox" name="ricordamelo" checked /> <span>Ripescalo tra i miei ricordi quando sono giù</span>`;
      form.appendChild(cbWrap);
    }

    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'btn btn--primary btn--full';
    submit.textContent = 'Salva';
    form.appendChild(submit);

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      const data = {};
      for (const [k, v] of fd.entries()) {
        const clean = typeof v === 'string' ? v.trim() : v;
        if (clean !== '') data[k] = clean;
      }
      if (type === 'bello' || type === 'pensiero') {
        const cb = form.querySelector('input[name="ricordamelo"]');
        if (cb) data.ricordamelo = cb.checked;
      }

      const hasContent = Object.keys(data).some((k) => k !== 'ricordamelo' && data[k]);
      if (!hasContent) {
        showToast('Scrivi o seleziona almeno un campo');
        return;
      }

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        date: getLogicalDateISO(),
        createdAt: new Date().toISOString(),
        data,
      };
      entries.unshift(entry);
      saveEntries();
      closeModal();
      renderAll();
      showToast('Salvato');
    });

    body.appendChild(form);
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    clearInterval(pauseInterval);
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  // --- DIARIO RENDER ---
  const FIELD_LABELS = {
    nota_libera: '',
    sveglia: 'Sveglia',
    energia: 'Energia',
    testa: 'Testa',
    rientro: 'Cosa per il rientro',
    cosa_bene: 'Cosa mi farebbe bene oggi',
    stato: 'Come arrivo',
    voglia_letto: 'Voglia letto o schermi',
    trigger: 'Trigger',
    persona: 'Persona da sentire',
    sollievo: 'Sollievo di oggi',
    impulso: 'Impulsi',
    piano_telefono: 'Piano telefono',
    contesto: 'Contesto',
    sollievo_10: '10% di sollievo',
    cosa: 'Cosa è successo',
    perche: 'Cosa ha fatto bene',
    testo: '',
    categoria: 'Categorie',
    tag: 'Collegato a',
  };

  function getEntryCategories(entry) {
    const raw = entry.data.categoria || entry.data.tag || '';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function renderCategoryFilters() {
    const row = document.getElementById('diario-category-filters');
    const usedCats = new Set();
    entries.forEach((e) => getEntryCategories(e).forEach((c) => usedCats.add(c)));

    if (!usedCats.size || (currentFilter !== 'all' && currentFilter !== 'pensiero' && currentFilter !== 'bello')) {
      row.classList.add('hidden');
      currentCategoryFilter = 'all';
      return;
    }

    row.classList.remove('hidden');
    row.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `chip ${currentCategoryFilter === 'all' ? 'active' : ''}`;
    allBtn.textContent = 'Tutte le categorie';
    allBtn.addEventListener('click', () => {
      currentCategoryFilter = 'all';
      renderDiario();
    });
    row.appendChild(allBtn);

    Array.from(usedCats)
      .sort()
      .forEach((cat) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chip ${currentCategoryFilter === cat ? 'active' : ''}`;
        btn.textContent = cat;
        btn.addEventListener('click', () => {
          currentCategoryFilter = cat;
          renderDiario();
        });
        row.appendChild(btn);
      });
  }

  function renderDiario() {
    renderCategoryFilters();
    const container = document.getElementById('diario-list');
    const filtered = entries.filter((e) => {
      if (currentFilter === 'checkin' && !['mattina', 'pomeriggio', 'sera'].includes(e.type)) return false;
      if (currentFilter !== 'all' && currentFilter !== 'checkin' && e.type !== currentFilter) return false;
      if (currentCategoryFilter !== 'all') {
        const cats = getEntryCategories(e);
        if (!cats.includes(currentCategoryFilter)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state">Nessun appunto con questo filtro. Scrivi liberamente dalla pagina Oggi.</div>`;
      return;
    }

    container.innerHTML = '';
    let lastDate = null;

    filtered.forEach((entry) => {
      if (entry.date !== lastDate) {
        lastDate = entry.date;
        const h = document.createElement('h3');
        h.className = 'day-heading';
        h.textContent = formatDayHeading(entry.date);
        container.appendChild(h);
      }

      const card = document.createElement('article');
      card.className = 'entry-card';

      const header = document.createElement('div');
      header.className = 'entry-header';
      const titleWrap = document.createElement('div');
      titleWrap.className = 'entry-title-wrap';
      const typeSpan = document.createElement('span');
      typeSpan.className = 'entry-type';
      typeSpan.textContent = TYPE_LABELS[entry.type] || entry.type;
      titleWrap.appendChild(typeSpan);

      getEntryCategories(entry).forEach((cat) => {
        const badge = document.createElement('span');
        badge.className = 'entry-cat-badge';
        badge.textContent = cat;
        titleWrap.appendChild(badge);
      });

      const right = document.createElement('div');
      right.className = 'entry-right';
      const time = document.createElement('span');
      time.className = 'entry-time';
      time.textContent = formatTime(entry.createdAt);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'entry-delete';
      del.textContent = 'Elimina';
      del.addEventListener('click', () => {
        if (confirm('Eliminare questo appunto?')) {
          entries = entries.filter((x) => x.id !== entry.id);
          saveEntries();
          renderAll();
          showToast('Eliminato');
        }
      });
      right.append(time, del);
      header.append(titleWrap, right);
      card.appendChild(header);

      const lines = document.createElement('div');
      lines.className = 'entry-lines';
      Object.entries(entry.data).forEach(([k, v]) => {
        if (k === 'ricordamelo' || k === 'categoria' || k === 'tag' || !v) return;
        const line = document.createElement('div');
        line.className = 'entry-line';
        const lbl = FIELD_LABELS[k];
        if (lbl) {
          const strong = document.createElement('strong');
          strong.textContent = `${lbl}: `;
          line.appendChild(strong);
        }
        line.appendChild(document.createTextNode(k === 'energia' ? `${v}/5` : String(v)));
        lines.appendChild(line);
      });
      card.appendChild(lines);
      container.appendChild(card);
    });
  }

  // --- EXPORT ---
  function getExportEntries() {
    const val = document.getElementById('export-range').value;
    if (val === 'all') return entries;
    const days = Number(val);
    const cutoff = Date.now() - days * 86400000;
    return entries.filter((e) => new Date(e.createdAt).getTime() >= cutoff);
  }

  function buildMarkdown(list) {
    if (!list.length) return '# Glade\n\nNessun dato nel periodo selezionato.\n';
    const byDate = {};
    [...list].reverse().forEach((e) => {
      if (!byDate[e.date]) byDate[e.date] = [];
      byDate[e.date].push(e);
    });

    let md = `# Glade — Diario del ${getLogicalDateISO()}\n\n`;
    Object.keys(byDate)
      .sort()
      .forEach((date) => {
        md += `## ${date}\n\n`;
        byDate[date].forEach((e) => {
          const cats = getEntryCategories(e);
          const catSuffix = cats.length ? ` [${cats.join(', ')}]` : '';
          md += `### ${TYPE_LABELS[e.type]} (${formatTime(e.createdAt)})${catSuffix}\n`;
          Object.entries(e.data).forEach(([k, v]) => {
            if (k === 'ricordamelo' || k === 'categoria' || k === 'tag' || !v) return;
            const lbl = FIELD_LABELS[k];
            md += lbl
              ? `- **${lbl}:** ${k === 'energia' ? `${v}/5` : v}\n`
              : `- ${v}\n`;
          });
          md += '\n';
        });
      });
    return md;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function renderExportStats() {
    const list = getExportEntries();
    const days = new Set(list.map((e) => e.date)).size;
    document.getElementById('export-stats').textContent =
      `${list.length} appunti su ${days} ${days === 1 ? 'giorno' : 'giorni'}`;
  }

  function renderAll() {
    renderHeaderAndToday();
    renderDiario();
    renderExportStats();
  }

  // --- EVENTS ---
  document.querySelectorAll('[data-open-form]').forEach((btn) => {
    btn.addEventListener('click', () => openForm(btn.dataset.openForm));
  });

  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('modal-backdrop').addEventListener('click', (ev) => {
    if (ev.target.id === 'modal-backdrop') closeModal();
  });

  document.getElementById('btn-next-memory').addEventListener('click', () => {
    currentMemoryIndex += 1;
    renderMemorySpotlight();
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));
      if (tab === 'esporta') renderExportStats();
    });
  });

  document.querySelectorAll('#diario-filters .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      currentFilter = chip.dataset.filter;
      currentCategoryFilter = 'all';
      document.querySelectorAll('#diario-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderDiario();
    });
  });

  document.getElementById('export-range').addEventListener('change', renderExportStats);

  document.getElementById('btn-share-md').addEventListener('click', async () => {
    const md = buildMarkdown(getExportEntries());
    try {
      await navigator.share({ title: `Glade (${getLogicalDateISO()})`, text: md });
    } catch {}
  });

  document.getElementById('btn-copy-md').addEventListener('click', async () => {
    const md = buildMarkdown(getExportEntries());
    try {
      await navigator.clipboard.writeText(md);
      showToast('Markdown copiato');
    } catch {
      downloadFile(`glade-${getLogicalDateISO()}.md`, md, 'text/markdown');
      showToast('File .md scaricato');
    }
  });

  document.getElementById('btn-download-md').addEventListener('click', () => {
    const md = buildMarkdown(getExportEntries());
    downloadFile(`glade-${getLogicalDateISO()}.md`, md, 'text/markdown');
    showToast('File .md scaricato');
  });

  document.getElementById('btn-download-json').addEventListener('click', () => {
    const json = JSON.stringify(entries, null, 2);
    downloadFile(`glade-${getLogicalDateISO()}.json`, json, 'application/json');
    showToast('Backup .json scaricato');
  });

  document.getElementById('btn-import-json').addEventListener('click', () => {
    document.getElementById('input-import-json').click();
  });

  document.getElementById('input-import-json').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed)) throw new Error();
        entries = parsed;
        saveEntries();
        renderAll();
        showToast(`Ripristinati ${entries.length} appunti`);
      } catch {
        showToast('File JSON non valido');
      }
    };
    reader.readAsText(file);
  });

  renderFreeCategories();
  renderAll();
})();
