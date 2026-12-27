// ============================================================
// CRITERION AMAZING COLLEGE — MAIN APP (Web Service Edition)
// ============================================================

let currentPage = 'dashboard';
let currentClass = '';
let editStudentId = null;
let editResultId = null;
let previewStudentId = null;
let subjectsClass = '';   // selected class on the admin Subjects page
let subjectsSession = ''; // selected session on the admin Subjects page (blank = use global settings)
let subjectsTerm = '';    // selected term on the admin Subjects page (blank = use global settings)

function isAdmin() { return API.getRole() === 'admin'; }
// Graduated students are kept in the database forever (results, passport, etc.)
// but are excluded from every "current school" view — dashboards, class
// rosters, the Results page, batch printing. They only show up in the
// dedicated Graduated tab, where their full history can still be pulled up.
function activeStudents() {
  return (DB.getStudents() || []).filter(s => (s.status || 'active') !== 'graduated');
}
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function doLogout() {
  sessionStorage.removeItem('cc_token');
  sessionStorage.removeItem('cc_role');
  sessionStorage.removeItem('cc_user');
  sessionStorage.removeItem('cc_school');
  DB.invalidate();
  currentPage = 'dashboard';
  renderLoginPage();
}

function navigate(page, params={}) {
  // The Subjects admin page can browse a different term than the one
  // currently active in Settings. Once the admin leaves it (for anywhere
  // other than the result-entry screen, which manages its own term), snap
  // CLASS_SUBJECTS back to the global current term so every other screen
  // reflects the right list.
  const leavingSubjectsContext = currentPage === 'subjects' && page !== 'subjects' && page !== 'enter_result';

  // Student records are read-only while browsing an archived session — bounce
  // straight back to the read-only list rather than opening a form that would
  // fail (or silently mislead) on save.
  if ((page === 'add_student' || page === 'edit_student') && DB.getSettings().isHistoricalSession) {
    alert(`You're viewing the archived "${DB.getSettings().session}" session, so students can't be added or edited here. Switch Settings back to the current session first.`);
    page = 'students';
  }

  currentPage = page;
  if (params.classId !== undefined) currentClass = params.classId;
  if (params.studentId !== undefined) editStudentId = params.studentId;
  if (params.previewId !== undefined) previewStudentId = params.previewId;
  render();
  window.scrollTo(0,0);

  if (page === 'graduated') {
    // Section-completion / graduation milestones can be created by editing
    // any student's class, not just via bulk promotion — refetch on every
    // visit so the tab never shows stale history.
    API.get('/api/milestones').then(rows => {
      DB._milestones = rows || [];
      if (currentPage === 'graduated') render();
    });
  }

  if (page === 'move_to_p5') {
    refreshP5Candidates();
  }

  if (leavingSubjectsContext) {
    subjectsSession = '';
    subjectsTerm = '';
    loadClassSubjects().then(render);
  }
}

// ── LOGIN / HOME PAGES ────────────────────────────────────────
// Entry points:  /          → home: choose a school (or Admin / Bursar)
//                /primary   → Nursery & Primary School teacher/admin login
//                /college   → College Osogbo teacher/admin login
//                /admin     → Admin / Bursar login (the original admin portal)
let _loginPortal = 'admin'; // 'primary' | 'college' | 'admin' — sent to /api/login

function portalFromPath() {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (p === '/primary') return 'primary';
  if (p === '/college') return 'college';
  if (p === '/admin')   return 'admin';
  return '';
}
function goPortal(portal) {
  const path = portal === 'admin' ? '/admin' : SCHOOLS[portal].path;
  history.pushState({}, '', path);
  renderLoginPage();
}
function goHome() {
  history.pushState({}, '', '/');
  renderLoginPage();
}

function renderLoginPage() {
  const portal = portalFromPath();
  if (portal === 'primary' || portal === 'college') return renderSchoolLogin(portal);
  if (portal === 'admin') return renderAdminLogin();
  return renderHomePage();
}

function renderHomePage() {
  _loginPortal = '';
  const card = (key) => {
    const sc = SCHOOLS[key];
    return `
      <button class="school-card" onclick="goPortal('${key}')">
        <img src="${sc.logo}" alt="${escapeHtml(sc.name)} logo" />
        <div class="school-card-name">${escapeHtml(sc.name)}</div>
        <div class="school-card-range">${escapeHtml(sc.range)}</div>
        <span class="school-card-cta">Enter results →</span>
      </button>`;
  };
  document.getElementById('app').innerHTML = `
  <div class="home-screen">
    <div class="home-head">
      <div class="home-title">Result Management System</div>
      <div class="home-sub">Choose your school to continue</div>
    </div>
    <div class="school-grid">
      ${card('primary')}
      ${card('college')}
    </div>
    <button class="home-admin-link" onclick="goPortal('admin')">🔐 Admin / Bursar login</button>
  </div>`;
}

function renderSchoolLogin(key) {
  _loginPortal = key;
  const sc = SCHOOLS[key];
  document.getElementById('app').innerHTML = `
  <div class="login-screen">
    <div class="card login-card">
      <div class="login-logo">
        <img src="${sc.logo}" alt="" style="width:120px;height:120px;object-fit:contain;display:block;margin:0 auto;border-radius:0;" />
        <div class="login-school" style="text-transform:uppercase;">${escapeHtml(sc.name)}</div>
        <div class="login-sub">Result Entry Portal &nbsp;·&nbsp; ${escapeHtml(sc.range)}</div>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label>Username</label>
        <input id="login-username" type="text" class="input" placeholder="Your username" autocomplete="username"
          onkeydown="if(event.key==='Enter')doLogin()" />
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Password</label>
        <input id="login-password" type="password" class="input" placeholder="••••••••" autocomplete="current-password"
          onkeydown="if(event.key==='Enter')doLogin()" />
      </div>
      <div id="login-error" style="color:#dc2626;font-size:13px;margin-bottom:12px;min-height:18px;"></div>
      <button class="btn btn-primary" style="width:100%;" onclick="doLogin()">Sign In →</button>
      <div class="login-back"><a href="/" onclick="event.preventDefault();goHome();">← Choose a different school</a></div>
    </div>
  </div>`;
  setTimeout(() => { const u = document.getElementById('login-username'); if (u) u.focus(); }, 100);
}

function renderAdminLogin() {
  _loginPortal = 'admin';
  const logoHTML = (typeof SCHOOL_LOGO !== 'undefined' && SCHOOL_LOGO)
    ? `<img src="${SCHOOL_LOGO}" style="width:90px;height:90px;object-fit:contain;border-radius:50%;display:block;margin:0 auto;" />`
    : `<div style="width:90px;height:90px;background:linear-gradient(135deg,#1a6e3c,#55A845);border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:28px;margin:0 auto;">CC</div>`;

  document.getElementById('app').innerHTML = `
  <div class="login-screen">
    <div class="card login-card">
      <div class="login-logo">
        ${logoHTML}
        <div class="login-school">CRITERION AMAZING COLLEGE</div>
        <div class="login-sub">OSOGBO &nbsp;·&nbsp; Result Management System</div>
      </div>

      <div class="role-selector">
        <button class="role-btn active" id="btn-admin" onclick="selectRole('admin')">
          <div class="role-icon">🔐</div>
          <div class="role-label">Admin</div>
          <div class="role-desc">Full access</div>
        </button>
        <button class="role-btn" id="btn-bursar" onclick="selectRole('bursar')">
          <div class="role-icon">💰</div>
          <div class="role-label">Bursar</div>
          <div class="role-desc">Receipts</div>
        </button>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label>Username</label>
        <input id="login-username" type="text" class="input" placeholder="admin"
          value="admin" onkeydown="if(event.key==='Enter')doLogin()" />
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Password</label>
        <input id="login-password" type="password" class="input" placeholder="••••••••"
          onkeydown="if(event.key==='Enter')doLogin()" />
      </div>
      <div id="login-error" style="color:#dc2626;font-size:13px;margin-bottom:12px;min-height:18px;"></div>
      <button class="btn btn-primary" style="width:100%;" onclick="doLogin()">Sign In →</button>
      <div class="login-back"><a href="/" onclick="event.preventDefault();goHome();">← Back to school selection</a></div>
      <div class="login-back" style="margin-top:4px;font-size:11px;">Teachers: sign in from your school's card on the home page.</div>
    </div>
  </div>`;
}

let _selectedRole = 'admin';
function selectRole(role) {
  _selectedRole = role;
  document.getElementById('btn-admin').classList.toggle('active', role === 'admin');
  const bursarBtn = document.getElementById('btn-bursar');
  if (bursarBtn) bursarBtn.classList.toggle('active', role === 'bursar');
  document.getElementById('login-username').value = role === 'admin' ? 'admin' : '';
  document.getElementById('login-username').focus();
}

async function doLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl    = document.getElementById('login-error');
  errEl.textContent = '';
  if (!username || !password) { errEl.textContent = 'Enter username and password'; return; }
  try {
    const res  = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, portal: _loginPortal || undefined })
    });
    const data = await res.json();
    if (!res.ok) { errEl.textContent = data.error || 'Login failed'; return; }
    sessionStorage.setItem('cc_token', data.token);
    sessionStorage.setItem('cc_role',  data.role);
    sessionStorage.setItem('cc_user',  JSON.stringify({ name: data.name, username: data.username, role: data.role }));
    sessionStorage.setItem('cc_school', data.school || '');
    currentClass = '';
    // Anyone who came in through a school portal lands on that school's Results.
    currentPage = (data.role === 'teacher' || data.school) ? 'results' : data.role === 'bursar' ? 'receipts' : 'dashboard';
    try {
      await DB.init();
    } catch(initErr) {
      console.error('DB.init failed:', initErr);
      errEl.textContent = 'Connected but failed to load data: ' + initErr.message;
      return;
    }
    render();
  } catch(e) {
    console.error('Login error:', e);
    errEl.textContent = 'Server error: ' + e.message;
  }
}

// ── Check for share token in URL ─────────────────────────────
async function checkShareToken() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('share');
  if (token) {
    try {
      const data = await fetch('/api/share/' + token).then(r => r.json());
      if (data && data.student) {
        // Store for public result page
        window._shareStudent = data.student;
        window._shareResult  = data.result;
        // Inject settings so stamp & resumption date render correctly
        if (data.settings) DB._settings = data.settings;
        previewStudentId = data.student.id;
        currentPage = 'public_result';
        render();
        return true;
      }
    } catch(e) {}
  }
  return false;
}

// ── Main Render ──────────────────────────────────────────────
function render() {
  const app = document.getElementById('app');
  if (currentPage === 'public_result') { app.innerHTML = renderPublicResult(); return; }
  if (!API.getToken()) { renderLoginPage(); return; }
  app.innerHTML = `
    <div class="layout">
      ${renderSidebar()}
      <div class="main-area" id="main-content">
        ${renderPage()}
      </div>
    </div>`;
  attachPageEvents();
}

// ── LOGIN (handled by renderLoginPage above) ─────────────────
function attachLoginEvents() {}  // no-op, kept for compat

// ── SIDEBAR ──────────────────────────────────────────────────
function renderSidebar() {
  const admin = isAdmin();
  const user  = API.getUser() || {};
  const school = currentSchool(); // null in the Admin portal
  const logoImgHTML = school
    ? `<img src="${school.logo}" style="width:40px;height:40px;object-fit:contain;background:#fff;border-radius:8px;padding:2px;" />`
    : (typeof SCHOOL_LOGO !== 'undefined' && SCHOOL_LOGO)
      ? `<img src="${SCHOOL_LOGO}" style="width:38px;height:38px;border-radius:50%;object-fit:contain;border:2px solid rgba(255,255,255,0.3);" />`
      : `<div class="logo-circle-sm">CC</div>`;
  // School portals are a focused result-entry workspace; the Admin portal keeps its full menu.
  const nav = school ? [
    { id:'results', icon:'📋', label:'Results' },
    ...(admin ? [{ id:'batch_print', icon:'🖨️', label:'Batch Print' }] : []),
  ] : [
    ...(admin ? [{ id:'dashboard',   icon:'🏠', label:'Dashboard' }]   : []),
    ...(admin ? [{ id:'students',    icon:'👥', label:'Students' }]    : []),
    { id:'results',     icon:'📋', label:'Results' },
    ...(admin ? [{ id:'batch_print', icon:'🖨️', label:'Batch Print' }] : []),
    ...(admin ? [{ id:'graduated',   icon:'🎓', label:'Graduated' }]   : []),
    ...(admin ? [{ id:'teachers',    icon:'👩‍🏫', label:'Teachers' }]   : []),
    ...(admin ? [{ id:'subjects',    icon:'📚', label:'Subjects' }]    : []),
    ...(admin ? [{ id:'settings',    icon:'⚙️', label:'Settings' }]    : []),
    ...((admin || API.getRole() === 'bursar') ? [{ id:'receipts', icon:'🧾', label:'Receipts' }] : []),
    ...(admin ? [{ id:'bursars', icon:'💰', label:'Bursars' }] : []),
    ...(admin ? [{ id:'admissions', icon:'📋', label:'Admissions' }] : []),
  ];
  return `
  <aside class="sidebar">
    <div class="sidebar-logo">
      ${logoImgHTML}
      <div>
        <div class="sidebar-school">${school ? escapeHtml(school.name) : 'Criterion Amazing College'}</div>
        <div class="sidebar-sub">${school ? (admin ? 'Admin · Result Entry' : 'Teacher Portal') : (admin ? 'Admin Portal' : 'Teacher Portal')}</div>
      </div>
    </div>
    <nav class="sidebar-nav">
      ${nav.map(n=>`
        <button class="nav-item ${currentPage===n.id?'active':''}" onclick="navigate('${n.id}')">
          <span class="nav-icon">${n.icon}</span>
          <span>${n.label}</span>
        </button>`).join('')}
    </nav>
    <div style="padding:8px 8px 4px;">
      <div style="padding:8px 12px;font-size:11px;color:rgba(255,255,255,0.5);">
        ${user.name || user.username || ''}<br/>
        <span style="background:rgba(255,255,255,0.15);color:rgba(255,255,255,0.9);padding:1px 7px;border-radius:99px;font-weight:700;font-size:10px;">${(user.role||'').toUpperCase()}</span>
      </div>
    </div>
    <button class="nav-item logout-btn" onclick="doLogout()">
      <span class="nav-icon">🚪</span><span>Logout</span>
    </button>
  </aside>`;
}

// ── PAGE ROUTER ──────────────────────────────────────────────
function renderPage() {
  const admin = isAdmin();
  switch(currentPage) {
    case 'dashboard':     return admin ? renderDashboard() : renderResults();
    case 'students':      return admin ? renderStudents()  : renderResults();
    case 'add_student':   return admin ? renderAddStudent() : renderResults();
    case 'edit_student':  return admin ? renderAddStudent(editStudentId) : renderResults();
    case 'results':       return renderResults();
    case 'enter_result':  return renderEnterResult();
    case 'preview_result':return renderPreviewResult();
    case 'batch_print':   return admin ? renderBatchPrint() : renderResults();
    case 'graduated':     return admin ? renderGraduatedStudents() : renderResults();
    case 'move_to_p5':    return admin ? renderMoveToPrimary5() : renderResults();
    case 'teachers':      return admin ? renderTeachers()   : renderResults();
    case 'subjects':      return admin ? renderSubjects()   : renderResults();
    case 'settings':      return admin ? renderSettings()   : renderResults();
    case 'receipts':      if (admin || API.getRole() === 'bursar') { setTimeout(renderReceiptsPage, 0); return '<div style="padding:40px;text-align:center;color:var(--text-muted);">Loading receipts…</div>'; } return renderResults();
    case 'bursars':       return admin ? renderBursars()    : renderResults();
    case 'admissions':    if (admin) { setTimeout(renderAdmissions, 0); return '<div style="padding:40px;text-align:center;color:var(--text-muted);">Loading admissions…</div>'; } return renderResults();
    default:              return admin ? renderDashboard()  : renderResults();
  }
}

// ── DASHBOARD ────────────────────────────────────────────────
function renderDashboard() {
  const students = activeStudents();
  const results  = DB.getResults();
  const settings = DB.getSettings();
  const graduatedCount = DB.getStudents().filter(s => s.status === 'graduated').length;
  const classCounts = {};
  ALL_CLASSES.forEach(c => { classCounts[c] = students.filter(s=>s.classId===c).length; });
  const totalStudents = students.length;
  const totalResults  = results.length;

  return `
  <div class="page-header">
    <h1 class="page-title">Dashboard</h1>
    <div class="page-meta">${settings.session} &nbsp;·&nbsp; ${settings.term}${settings.isHistoricalSession ? ' &nbsp;·&nbsp; 📅 Archived (read-only)' : ''}</div>
  </div>

  ${settings.isHistoricalSession ? `
  <div class="card" style="margin-bottom:16px;padding:14px 18px;background:#fff7ed;border-left:4px solid #c2410c;">
    <div style="font-size:13px;color:#7c2d12;">
      📅 You're viewing the archived <strong>${settings.session}</strong> session — every figure below reflects the school exactly as it stood back then.
    </div>
  </div>` : ''}

  <div class="stats-row">
    <div class="stat-card card">
      <div class="stat-icon" style="background:#e8f5e9;">👥</div>
      <div class="stat-body">
        <div class="stat-val">${totalStudents}</div>
        <div class="stat-lbl">Total Students</div>
      </div>
    </div>
    <div class="stat-card card">
      <div class="stat-icon" style="background:#e3f2fd;">📋</div>
      <div class="stat-body">
        <div class="stat-val">${totalResults}</div>
        <div class="stat-lbl">Results Entered</div>
      </div>
    </div>
    <div class="stat-card card">
      <div class="stat-icon" style="background:#f3e5f5;">🏫</div>
      <div class="stat-body">
        <div class="stat-val">${ALL_CLASSES.length}</div>
        <div class="stat-lbl">Classes</div>
      </div>
    </div>
    <div class="stat-card card">
      <div class="stat-icon" style="background:#fff3e0;">📊</div>
      <div class="stat-body">
        <div class="stat-val">${totalStudents>0?Math.round(totalResults/totalStudents*100)+'%':'—'}</div>
        <div class="stat-lbl">Results Complete</div>
      </div>
    </div>
    <div class="stat-card card card-hover" onclick="navigate('graduated')">
      <div class="stat-icon" style="background:#eef2ff;">🎓</div>
      <div class="stat-body">
        <div class="stat-val">${graduatedCount}</div>
        <div class="stat-lbl">Graduated</div>
      </div>
    </div>
  </div>

  <div class="section-title-row">
    <h2 class="section-title">Classes Overview</h2>
    <button class="btn btn-primary btn-sm" onclick="navigate('students')">Manage Students</button>
  </div>
  <div class="class-grid">
    ${ALL_CLASSES.map(cls => {
      const count = classCounts[cls];
      const classResults = results.filter(r => {
        const st = students.find(s=>s.id===r.studentId);
        return st && st.classId===cls && r.session===settings.session && r.term===settings.term;
      }).length;
      return `
      <div class="class-card card card-hover" onclick="navigate('students');currentClass='${cls}';render();">
        <div class="class-name">${cls}</div>
        <div class="class-stats">
          <span>${count} student${count!==1?'s':''}</span>
          <span class="badge ${classResults===count&&count>0?'badge-success':''}">${classResults}/${count} results</span>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

// ── STUDENTS ─────────────────────────────────────────────────
const STUDENT_STATUS_BADGE = {
  active:    { label: 'Active',    style: 'background:#e8f5e9;color:#1a6e3c;' },
  repeat:    { label: '🔁 Repeat', style: 'background:#fff7ed;color:#c2410c;' },
  graduated: { label: '🎓 Graduated', style: 'background:#eef2ff;color:#3730a3;' },
};
function studentStatusBadge(status) {
  const b = STUDENT_STATUS_BADGE[status] || STUDENT_STATUS_BADGE.active;
  return `<span class="badge" style="${b.style}">${b.label}</span>`;
}

let studentStatusFilter = '';
function renderStudents() {
  const students = activeStudents(); // graduated students live in the dedicated Graduated tab
  const filterClass = currentClass || '';
  let filtered = filterClass ? students.filter(s=>s.classId===filterClass) : students;
  if (studentStatusFilter) filtered = filtered.filter(s => (s.status || 'active') === studentStatusFilter);
  const settings = DB.getSettings();
  const readOnly = !!settings.isHistoricalSession;

  return `
  <div class="page-header">
    <h1 class="page-title">Students</h1>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
      <button class="btn btn-ghost" onclick="navigate('graduated')">🎓 View Graduated Students</button>
      <button class="btn btn-ghost" onclick="navigate('move_to_p5')">🔧 Move J.S.S 1 → Primary 5</button>
      ${filterClass
        ? `<button class="btn btn-secondary" onclick="downloadClassList('${filterClass.replace(/'/g,"\\'")}')">📥 Download ${filterClass} List</button>`
        : `<button class="btn btn-secondary" onclick="showDownloadClassModal()">📥 Download Class List</button>`
      }
      <button class="btn btn-primary" ${readOnly?'disabled title="Read-only while viewing an archived session"':''} onclick="navigate('add_student');editStudentId=null;">+ Add Student</button>
    </div>
  </div>

  ${readOnly ? `
  <div class="card" style="margin-bottom:16px;padding:14px 18px;background:#fff7ed;border-left:4px solid #c2410c;">
    <div style="font-size:13px;color:#7c2d12;">
      📅 You're viewing the archived <strong>${settings.session}</strong> session — students are shown in the class they were actually in back then, and this list is <strong>read-only</strong>. Switch Settings back to the current session to add, edit, or promote students.
    </div>
  </div>` : ''}

  <div class="filter-bar card" style="margin-bottom:16px;gap:16px;flex-wrap:wrap;">
    <div style="display:flex;align-items:center;gap:8px;">
      <label style="font-size:12px;font-weight:600;color:var(--text-muted);white-space:nowrap;">Filter by Class</label>
      <select class="input" style="width:180px;" onchange="currentClass=this.value;render();">
        <option value="">All Classes</option>
        ${ALL_CLASSES.map(c=>`<option value="${c}" ${filterClass===c?'selected':''}>${c}</option>`).join('')}
      </select>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <label style="font-size:12px;font-weight:600;color:var(--text-muted);white-space:nowrap;">Status</label>
      <select class="input" style="width:150px;" onchange="studentStatusFilter=this.value;render();">
        <option value="">All Statuses</option>
        <option value="active" ${studentStatusFilter==='active'?'selected':''}>Active</option>
        <option value="repeat" ${studentStatusFilter==='repeat'?'selected':''}>Repeat</option>
      </select>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <label style="font-size:12px;font-weight:600;color:var(--text-muted);white-space:nowrap;">Session</label>
      <input type="text" class="input" style="width:110px;" value="${settings.session}"
        onchange="quickChangeSession(this.value)" />
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <label style="font-size:12px;font-weight:600;color:var(--text-muted);">Term</label>
      <select class="input" style="width:130px;"
        onchange="quickChangeTerm(this.value)">
        ${TERMS.map(t=>`<option value="${t}" ${settings.term===t?'selected':''}>${t}</option>`).join('')}
      </select>
    </div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;">
    <table class="data-table">
      <thead>
        <tr>
          <th>Passport</th>
          <th>Name</th>
          <th>Adm. No</th>
          <th>Class</th>
          <th>Status</th>
          <th>Session</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.length === 0 ? `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted);">No students yet. <a href="#" onclick="navigate('add_student');editStudentId=null;">Add one →</a></td></tr>` :
          filtered.map(s => {
            const result = DB.getResult(s.id, settings.session, settings.term);
            return `
            <tr>
              <td>
                ${s.passport
                  ? `<img src="${s.passport}" style="width:36px;height:40px;object-fit:cover;border-radius:4px;border:1px solid #55A845;" />`
                  : `<div style="width:36px;height:40px;background:#e8f5e9;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:16px;">👤</div>`}
              </td>
              <td style="font-weight:600;">${s.name}</td>
              <td style="font-size:12px;white-space:nowrap;">${s.admissionNo ? escapeHtml(s.admissionNo) : '—'}</td>
              <td><span class="badge">${s.classId}</span></td>
              <td>${studentStatusBadge(s.status)}</td>
              <td style="color:var(--text-muted);font-size:12px;">${settings.session}</td>
              <td>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${readOnly
                    ? `<button class="btn btn-secondary btn-sm" disabled title="Read-only while viewing an archived session">Edit</button>`
                    : `<button class="btn btn-secondary btn-sm" onclick="editStudentId='${s.id}';navigate('edit_student');">Edit</button>`
                  }
                  ${result
                    ? `<button class="btn btn-secondary btn-sm" onclick="editStudentId='${s.id}';navigate('enter_result');">Edit Result</button>
                       <button class="btn btn-ghost btn-sm" onclick="previewStudentId='${s.id}';previewReturnPage='students';navigate('preview_result');">Preview</button>`
                    : `<button class="btn btn-primary btn-sm" onclick="editStudentId='${s.id}';navigate('enter_result');">Enter Result</button>`
                  }
                  ${readOnly
                    ? ''
                    : `<button class="btn btn-ghost btn-sm" style="color:#dc2626;" onclick="deleteStudent('${s.id}')">Delete</button>`
                  }
                </div>
              </td>
            </tr>`;
          }).join('')}
      </tbody>
    </table>
  </div>

  <!-- Download Class List Modal -->
  <div id="download-class-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:400px;padding:28px;">
      <h3 style="margin-bottom:16px;color:#1a6e3c;">📥 Download Student List</h3>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Select Class</label>
        <select id="download-class-select" class="input">
          <option value="">-- Select a Class --</option>
          ${ALL_CLASSES.map(c=>`<option value="${c}">${c}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" onclick="downloadSelectedClass()">📥 Download</button>
        <button class="btn btn-ghost" onclick="document.getElementById('download-class-modal').style.display='none'">Cancel</button>
      </div>
    </div>
  </div>`;
}

function showDownloadClassModal() {
  document.getElementById('download-class-modal').style.display = 'flex';
}

function downloadSelectedClass() {
  const sel = document.getElementById('download-class-select');
  const cls = sel ? sel.value : '';
  if (!cls) { alert('Please select a class.'); return; }
  document.getElementById('download-class-modal').style.display = 'none';
  downloadClassList(cls);
}

// ── DOWNLOAD CLASS LIST ───────────────────────────────────────
function downloadClassList(classId) {
  const settings  = DB.getSettings();
  const students  = activeStudents().filter(s => s.classId === classId);

  if (students.length === 0) {
    alert('No students found in ' + classId);
    return;
  }

  // Sort alphabetically
  const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name));

  // School logo + name follow the class (Nursery & Primary vs College)
  const school  = schoolOfClass(classId);
  const logoSrc = school.logo;
  const logoTag = logoSrc
    ? `<img src="${logoSrc}" style="width:80px;height:80px;object-fit:contain;" />`
    : `<div style="width:80px;height:80px;background:linear-gradient(135deg,#1a6e3c,#55A845);border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:26px;">CC</div>`;

  const rows = sorted.map((s, i) => {
    const passportCell = s.passport
      ? `<img src="${s.passport}" style="width:38px;height:44px;object-fit:cover;border-radius:3px;border:1px solid #55A845;display:block;margin:0 auto;" />`
      : `<div style="width:38px;height:44px;background:#e8f5e9;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:18px;margin:0 auto;">👤</div>`;
    const rowBg = i % 2 === 0 ? '#ffffff' : '#f0fdf4';
    return `
      <tr style="background:${rowBg};">
        <td style="text-align:center;padding:7px 10px;font-weight:700;color:#1a6e3c;font-size:13px;">${i + 1}</td>
        <td style="text-align:center;padding:7px 10px;">${passportCell}</td>
        <td style="padding:7px 14px;font-weight:600;font-size:13px;color:#111;">${s.name}</td>
        <td style="padding:7px 14px;font-size:12px;color:#333;white-space:nowrap;">${s.admissionNo || '—'}</td>
        <td style="padding:7px 14px;font-size:12px;color:#555;">${s.classId}</td>
        <td style="padding:7px 14px;font-size:12px;color:#555;">${settings.session || '—'}</td>
        <td style="padding:7px 14px;font-size:12px;color:#555;">${settings.term || '—'}</td>
        <td style="padding:7px 14px;font-size:12px;color:#aaa;"></td>
      </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>${classId} — Student List — ${school.name}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap');
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', Arial, sans-serif;
      background: #fff;
      color: #111;
      padding: 0;
    }
    .page-wrap {
      max-width: 820px;
      margin: 0 auto;
      padding: 32px 28px 40px;
    }

    /* ── Header ── */
    .school-header {
      display: flex;
      align-items: center;
      gap: 20px;
      border-bottom: 3px solid #1a6e3c;
      padding-bottom: 18px;
      margin-bottom: 20px;
    }
    .school-info { flex: 1; }
    .school-name {
      font-size: 22px;
      font-weight: 900;
      color: #1a6e3c;
      letter-spacing: 1px;
      text-transform: uppercase;
    }
    .school-address {
      font-size: 12px;
      color: #555;
      margin-top: 3px;
    }
    .school-motto {
      font-size: 11px;
      font-style: italic;
      color: #888;
      margin-top: 2px;
    }

    /* ── Document title strip ── */
    .doc-title-strip {
      background: linear-gradient(135deg, #1a6e3c, #55A845);
      color: white;
      padding: 10px 18px;
      border-radius: 6px;
      margin-bottom: 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .doc-title-strip .doc-title {
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 0.5px;
    }
    .doc-title-strip .doc-meta {
      font-size: 12px;
      opacity: 0.85;
    }

    /* ── Table ── */
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    thead tr {
      background: #1a6e3c;
      color: white;
    }
    thead th {
      padding: 9px 12px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      text-align: left;
    }
    thead th:first-child { text-align: center; width: 40px; }
    thead th:nth-child(2) { text-align: center; width: 60px; }
    tbody td { border-bottom: 1px solid #e5e7eb; vertical-align: middle; }
    tbody tr:last-child td { border-bottom: none; }

    /* ── Summary strip ── */
    .summary-strip {
      margin-top: 18px;
      padding: 10px 16px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-radius: 6px;
      font-size: 12px;
      color: #1a6e3c;
      display: flex;
      gap: 24px;
      flex-wrap: wrap;
    }
    .summary-strip span { font-weight: 700; }

    /* ── Footer ── */
    .doc-footer {
      margin-top: 32px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-top: 16px;
      border-top: 1px solid #e5e7eb;
      font-size: 11px;
      color: #aaa;
    }
    .signature-block {
      text-align: center;
      min-width: 180px;
    }
    .signature-line {
      border-top: 1px solid #555;
      margin-bottom: 4px;
      margin-top: 32px;
    }
    .signature-label { font-size: 11px; color: #555; font-weight: 600; }

    @media print {
      body { padding: 0; }
      .page-wrap { padding: 20px 16px; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
<div class="page-wrap">

  <!-- School Header -->
  <div class="school-header">
    <div>${logoTag}</div>
    <div class="school-info">
      <div class="school-name">${school.name}</div>
      <div class="school-address">Osogbo, Osun State, Nigeria</div>
      ${settings.schoolMotto ? `<div class="school-motto">"${settings.schoolMotto}"</div>` : ''}
    </div>
  </div>

  <!-- Document Title Strip -->
  <div class="doc-title-strip">
    <div class="doc-title">📋 Student List — ${classId}</div>
    <div class="doc-meta">
      Session: ${settings.session || '—'} &nbsp;|&nbsp; Term: ${settings.term || '—'} &nbsp;|&nbsp; Printed: ${new Date().toLocaleDateString('en-NG', { day:'2-digit', month:'long', year:'numeric' })}
    </div>
  </div>

  <!-- Print Button (hidden on print) -->
  <div class="no-print" style="margin-bottom:14px;display:flex;gap:10px;">
    <button onclick="window.print()" style="padding:8px 18px;background:#1a6e3c;color:white;border:none;border-radius:6px;font-size:13px;font-weight:600;cursor:pointer;">🖨️ Print / Save as PDF</button>
    <button onclick="window.close()" style="padding:8px 14px;background:#f3f4f6;color:#555;border:1px solid #ddd;border-radius:6px;font-size:13px;cursor:pointer;">Close</button>
  </div>

  <!-- Student Table -->
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Photo</th>
        <th>Student Name</th>
        <th>Adm. No</th>
        <th>Class</th>
        <th>Session</th>
        <th>Term</th>
        <th>Signature / Remark</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>

  <!-- Summary -->
  <div class="summary-strip">
    <div>Class: <span>${classId}</span></div>
    <div>Total Students: <span>${sorted.length}</span></div>
    <div>Session: <span>${settings.session || '—'}</span></div>
    <div>Term: <span>${settings.term || '—'}</span></div>
  </div>

  <!-- Footer / Signatures -->
  <div class="doc-footer">
    <div class="signature-block">
      <div class="signature-line"></div>
      <div class="signature-label">Class Teacher's Signature</div>
    </div>
    <div style="font-size:11px;color:#bbb;text-align:center;">
      ${school.name} — Result Management System<br/>
      Generated: ${new Date().toLocaleString('en-NG')}
    </div>
    <div class="signature-block">
      <div class="signature-line"></div>
      <div class="signature-label">Principal's Signature</div>
    </div>
  </div>

</div>
</body>
</html>`;

  const win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  win.document.title = classId + ' — Student List — ' + school.name;
}

// ── ADD/EDIT STUDENT ──────────────────────────────────────────
function renderAddStudent(studentId=null) {
  const student = studentId ? DB.getStudent(studentId) : null;
  const settings = DB.getSettings();
  return `
  <div class="page-header">
    <h1 class="page-title">${student ? 'Edit Student' : 'Add Student'}</h1>
    <button class="btn btn-ghost" onclick="navigate('students')">← Back</button>
  </div>
  <div class="card" style="max-width:600px;">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
      <div class="form-group" style="grid-column:1/-1;">
        <label>Full Name *</label>
        <input id="s-name" type="text" class="input" value="${student?.name||''}" placeholder="Enter student's full name" />
      </div>
      <div class="form-group">
        <label>Class *</label>
        <select id="s-class" class="input">
          <option value="">-- Select Class --</option>
          ${ALL_CLASSES.map(c=>`<option value="${c}" ${student?.classId===c?'selected':''}>${c}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>Days Attended</label>
        <input id="s-days" type="number" class="input" value="${student?.daysAttended||''}" placeholder="e.g. 60" />
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label>Admission No</label>
        ${student
          ? `<input id="s-admno" type="text" class="input" value="${escapeHtml(student.admissionNo||'')}" placeholder="CAN/26/0001" />
             <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Permanent ID used to match this student in Excel score sheets. It stays the same when the student is promoted. Only change it to correct a mistake — it must be unique.</div>`
          : `<input type="text" class="input" value="" placeholder="Assigned automatically when you save" disabled />
             <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">CAN/… for Nursery &amp; Primary, CAC/… for College, followed by the year and a running number.</div>`}
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label>Promotion Status</label>
        <select id="s-status" class="input">
          <option value="active" ${(!student || student.status==='active' || !student.status)?'selected':''}>Active — will be promoted normally at the next session</option>
          <option value="repeat" ${student?.status==='repeat'?'selected':''}>Repeat — stays in ${student?.classId||'this class'} at the next promotion</option>
          <option value="graduated" ${student?.status==='graduated'?'selected':''}>Graduated — has left the school</option>
        </select>
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Only affects what happens when the admin promotes all students for a new session. Leave as Active unless this student needs to repeat the class or has already graduated.</div>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label>Passport Photo</label>
        <div style="display:flex;align-items:center;gap:16px;">
          <div id="passport-preview" style="width:80px;height:90px;border:2px dashed #55A845;border-radius:6px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#f0fdf4;">
            ${student?.passport ? `<img src="${student.passport}" style="width:100%;height:100%;object-fit:cover;" />` : '<span style="font-size:24px;">📷</span>'}
          </div>
          <div>
            <input id="s-passport" type="file" accept="image/*" style="display:none;" onchange="previewPassport(this)" />
            <button class="btn btn-secondary btn-sm" onclick="document.getElementById('s-passport').click()">Upload Photo</button>
            <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">JPG, PNG · Max 2MB</div>
          </div>
        </div>
      </div>
    </div>
    <div style="display:flex;gap:12px;margin-top:20px;">
      <button class="btn btn-primary" onclick="saveStudent('${studentId||''}')">
        ${student ? 'Save Changes' : 'Add Student'}
      </button>
      <button class="btn btn-ghost" onclick="navigate('students')">Cancel</button>
    </div>
  </div>`;
}

function previewPassport(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const prev = document.getElementById('passport-preview');
    if (prev) prev.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:cover;" />`;
    window._passportData = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function saveStudent(id) {
  const name   = document.getElementById('s-name')?.value.trim();
  const cls    = document.getElementById('s-class')?.value;
  const days   = document.getElementById('s-days')?.value;
  const status = document.getElementById('s-status')?.value || 'active';
  if (!name) { alert('Please enter student name.'); return; }
  if (!cls)  { alert('Please select a class.'); return; }
  const existing = id ? DB.getStudent(id) : null;
  const passport = window._passportData || existing?.passport || null;
  const admNoField = document.getElementById('s-admno'); // only present when editing
  const student = {
    id: id || uid(),
    name, classId: cls, daysAttended: days, passport, status,
    admissionNo: admNoField ? admNoField.value.trim().toUpperCase() : (existing?.admissionNo || ''),
    createdAt: existing?.createdAt || Date.now(),
  };
  try {
    await DB.saveStudent(student); // cache is only updated after a successful save
    window._passportData = null;
    navigate('students');
  } catch (e) {
    alert(e.message || 'Could not save this student.');
  }
}

async function deleteStudent(id) {
  if (!confirm('Delete this student and all their results?')) return;
  try {
    await DB.deleteStudent(id);
    render();
  } catch (e) {
    alert(e.message || 'Could not delete this student.');
  }
}

// ============================================================
// GRADUATED STUDENTS — kept out of every "current school" view but
// never deleted. Full result history stays available for printing.
// ============================================================
function renderGraduatedStudents() {
  const graduates = DB.getStudents()
    .filter(s => s.status === 'graduated')
    .sort((a, b) => a.name.localeCompare(b.name));
  const allResults   = DB.getResults();
  const milestones   = DB.getMilestones();
  const finalIds     = new Set(graduates.map(s => s.id));

  // Section completions: students who finished Primary or Junior Secondary
  // but are still active elsewhere in the school (e.g. Primary 4 → J.S.S 1,
  // J.S.S 3 → S.S 1). Exclude anyone who has since fully left the school —
  // they're already covered in the Final Graduates table below.
  const sectionEvents = milestones
    .filter(m => !m.final && !finalIds.has(m.studentId))
    .map(m => ({ ...m, student: DB.getStudent(m.studentId) }))
    .filter(m => m.student);

  const resultChips = (studentId) => {
    const history = allResults
      .filter(r => r.studentId === studentId)
      .sort((a, b) => (b.session || '').localeCompare(a.session || '') || TERMS.indexOf(b.term) - TERMS.indexOf(a.term));
    if (history.length === 0) return `<span style="font-size:12px;color:var(--text-muted);">No results recorded</span>`;
    return `<div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${history.map(r => `
        <div style="display:flex;align-items:center;gap:4px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;padding:3px 6px;">
          <span style="font-size:11px;font-weight:600;color:#1a6e3c;">${r.session} · ${r.term}</span>
          <button class="btn btn-ghost btn-sm" style="padding:2px 6px;" title="Preview" onclick="previewGraduatedResult('${r.studentId}','${r.session}','${r.term}')">👁</button>
          <button class="btn btn-ghost btn-sm" style="padding:2px 6px;" title="Print" onclick="printResult('${r.studentId}','${r.session}','${r.term}')">🖨️</button>
        </div>`).join('')}
    </div>`;
  };

  return `
  <div class="page-header">
    <h1 class="page-title">🎓 Graduated Students</h1>
    <div style="display:flex;gap:8px;">
      <div style="font-size:13px;color:var(--text-muted);align-self:center;">${graduates.length} left the school · ${sectionEvents.length} section completion${sectionEvents.length!==1?'s':''}</div>
      <button class="btn btn-ghost" onclick="navigate('students')">← Back to Students</button>
    </div>
  </div>

  <div class="card" style="margin-bottom:20px;padding:14px 18px;background:#eef2ff;border-left:4px solid #3730a3;">
    <div style="font-size:13px;color:#312e81;">
      This tab records every graduation milestone — leaving the school entirely, and also completing Primary or Junior Secondary while continuing on elsewhere. Every result these students ever had is preserved and can be viewed or printed at any time.
    </div>
  </div>

  <h3 style="font-size:14px;color:#1a6e3c;margin-bottom:10px;">🏁 Final Graduates — Left the School</h3>
  <div class="card" style="padding:0;overflow:hidden;margin-bottom:28px;">
    <table class="data-table">
      <thead>
        <tr>
          <th>Passport</th>
          <th>Name</th>
          <th>Last Class</th>
          <th>Result History</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${graduates.length === 0
          ? `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--text-muted);">No one has fully left the school yet.</td></tr>`
          : graduates.map(s => `
              <tr>
                <td>
                  ${s.passport
                    ? `<img src="${s.passport}" style="width:36px;height:40px;object-fit:cover;border-radius:4px;border:1px solid #55A845;" />`
                    : `<div style="width:36px;height:40px;background:#e8f5e9;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:16px;">👤</div>`}
                </td>
                <td style="font-weight:600;">${s.name}</td>
                <td><span class="badge">${s.classId}</span></td>
                <td>${resultChips(s.id)}</td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-secondary btn-sm" onclick="reinstateStudent('${s.id}')">↩️ Reinstate</button>
                    <button class="btn btn-ghost btn-sm" style="color:#dc2626;" onclick="deleteStudent('${s.id}')">Delete</button>
                  </div>
                </td>
              </tr>`).join('')}
      </tbody>
    </table>
  </div>

  <h3 style="font-size:14px;color:#1a6e3c;margin-bottom:10px;">📘 Section Completions — Still Active Students</h3>
  <div class="card" style="padding:0;overflow:hidden;">
    <table class="data-table">
      <thead>
        <tr>
          <th>Passport</th>
          <th>Name</th>
          <th>Milestone</th>
          <th>Now In</th>
          <th>Session</th>
          <th>Result History</th>
        </tr>
      </thead>
      <tbody>
        ${sectionEvents.length === 0
          ? `<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text-muted);">No section completions recorded yet — these appear as students move from Primary 4/5 into J.S.S 1, or from J.S.S 3 into S.S 1.</td></tr>`
          : sectionEvents.map(m => {
              const s = m.student;
              return `
              <tr>
                <td>
                  ${s.passport
                    ? `<img src="${s.passport}" style="width:36px;height:40px;object-fit:cover;border-radius:4px;border:1px solid #55A845;" />`
                    : `<div style="width:36px;height:40px;background:#e8f5e9;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:16px;">👤</div>`}
                </td>
                <td style="font-weight:600;">${s.name}</td>
                <td>
                  <div style="font-size:12px;font-weight:600;color:#3730a3;">🎓 ${m.label}</div>
                  <div style="font-size:11px;color:var(--text-muted);">${m.fromClass} → ${m.toClass}</div>
                </td>
                <td>
                  <span class="badge">${s.classId}</span> ${studentStatusBadge(s.status)}
                </td>
                <td style="color:var(--text-muted);font-size:12px;">${m.session}</td>
                <td>${resultChips(s.id)}</td>
              </tr>`;
            }).join('')}
      </tbody>
    </table>
  </div>`;
}

async function reinstateStudent(id) {
  const student = DB.getStudent(id);
  if (!student) return;
  if (!confirm(`Reinstate ${student.name} as an active student in ${student.classId}?`)) return;
  try {
    await DB.saveStudent({ ...student, status: 'active' });
    await DB.init();
    navigate('students');
  } catch (e) {
    alert(e.message || 'Could not reinstate this student.');
  }
}

// ============================================================
// MOVE J.S.S 1 → PRIMARY 5 — a correction tool, always acting on the
// live roster regardless of what session Settings is currently showing.
// Exists because Primary 5 didn't exist yet the first time promotion ran,
// so every real Primary 4 student was pushed straight into J.S.S 1.
// ============================================================
let liveP5Candidates = null; // null = loading; [] = loaded, empty
let p5Selected = new Set();

async function refreshP5Candidates() {
  liveP5Candidates = null;
  if (currentPage === 'move_to_p5') render();
  try {
    const rows = await DB.getLiveStudents();
    liveP5Candidates = rows.filter(s => s.classId === 'J.S.S 1' && s.status !== 'graduated');
  } catch (e) {
    liveP5Candidates = [];
  }
  p5Selected = new Set();
  if (currentPage === 'move_to_p5') render();
}

function renderMoveToPrimary5() {
  return `
  <div class="page-header">
    <h1 class="page-title">🔧 Move Students: J.S.S 1 → Primary 5</h1>
    <button class="btn btn-ghost" onclick="navigate('students')">← Back to Students</button>
  </div>

  <div class="card" style="margin-bottom:16px;padding:14px 18px;background:#eef2ff;border-left:4px solid #3730a3;">
    <div style="font-size:13px;color:#312e81;">
      This always acts on your <strong>live, current</strong> roster, no matter what session Settings is showing — built for correcting Primary 4 students who were promoted straight into J.S.S 1 before Primary 5 existed. Select who should actually be in Primary 5 and move them in one go. This does <em>not</em> log a "Completed Primary School" milestone, since they never really left Primary in the first place.
    </div>
  </div>

  ${liveP5Candidates === null
    ? `<div class="card" style="padding:40px;text-align:center;color:var(--text-muted);">Loading current J.S.S 1 roster…</div>`
    : liveP5Candidates.length === 0
      ? `<div class="card" style="padding:40px;text-align:center;color:var(--text-muted);">No students are currently in J.S.S 1.</div>`
      : `
      <div class="card" style="padding:0;overflow:hidden;">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:36px;"><input type="checkbox" onchange="toggleAllP5(this.checked)" ${p5Selected.size===liveP5Candidates.length?'checked':''} /></th>
              <th>Passport</th>
              <th>Name</th>
              <th>Class</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${liveP5Candidates.map(s => `
              <tr>
                <td><input type="checkbox" value="${s.id}" ${p5Selected.has(s.id)?'checked':''} onchange="toggleP5(this.checked,'${s.id}')" /></td>
                <td>
                  ${s.passport
                    ? `<img src="${s.passport}" style="width:36px;height:40px;object-fit:cover;border-radius:4px;border:1px solid #55A845;" />`
                    : `<div style="width:36px;height:40px;background:#e8f5e9;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:16px;">👤</div>`}
                </td>
                <td style="font-weight:600;">${s.name}</td>
                <td><span class="badge">${s.classId}</span></td>
                <td><button class="btn btn-secondary btn-sm" onclick="moveOneToPrimary5('${s.id}')">↩️ Move to Primary 5</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div style="margin-top:16px;">
        <button class="btn btn-primary" onclick="moveSelectedToPrimary5()" ${p5Selected.size===0?'disabled':''}>↩️ Move Selected to Primary 5 (${p5Selected.size})</button>
      </div>`
  }`;
}

function toggleP5(checked, id) {
  if (checked) p5Selected.add(id); else p5Selected.delete(id);
  render();
}
function toggleAllP5(checked) {
  p5Selected = new Set(checked && liveP5Candidates ? liveP5Candidates.map(s=>s.id) : []);
  render();
}

async function moveOneToPrimary5(id) {
  const student = (liveP5Candidates || []).find(s=>s.id===id);
  if (!student) return;
  if (!confirm(`Move ${student.name} from J.S.S 1 to Primary 5?`)) return;
  try {
    await DB.moveStudentClassLive(id, 'Primary 5');
    await refreshP5Candidates();
  } catch (e) {
    alert(e.message || 'Could not move this student.');
  }
}

async function moveSelectedToPrimary5() {
  if (p5Selected.size === 0) return;
  if (!confirm(`Move ${p5Selected.size} student(s) from J.S.S 1 to Primary 5?`)) return;
  let ok = 0, failed = 0;
  for (const id of [...p5Selected]) {
    try { await DB.moveStudentClassLive(id, 'Primary 5'); ok++; }
    catch (e) { failed++; }
  }
  await refreshP5Candidates();
  alert(`Moved ${ok} student(s) to Primary 5.` + (failed > 0 ? ` ${failed} failed.` : ''));
}

// ── RESULTS ──────────────────────────────────────────────────
function renderResults() {
  const settings = DB.getSettings();
  const students = activeStudents(); // graduated students' results stay in the Graduated tab
  const filterClass = currentClass || '';
  const filtered = filterClass ? students.filter(s=>s.classId===filterClass) : students;

  // Compute rankings per class
  const classRankings = {};
  ALL_CLASSES.forEach(cls => {
    const clsStudents = students.filter(s=>s.classId===cls);
    const withAvg = clsStudents.map(s => {
      const r = DB.getResult(s.id, settings.session, settings.term);
      return { id:s.id, avg: computeStudentAvg(s, r) };
    }).sort((a,b)=>b.avg-a.avg);
    withAvg.forEach((s,i) => { classRankings[s.id] = { rank:i+1, total:clsStudents.length }; });
  });

  return `
  <div class="page-header">
    <h1 class="page-title">Results${currentSchool() ? ' — ' + escapeHtml(currentSchool().short) : ''}</h1>
    <div style="display:flex;gap:8px;align-items:center;"><div style="font-size:13px;color:var(--text-muted);">${settings.session} · ${settings.term}</div>${isAdmin() ? `<button class="btn btn-secondary btn-sm" onclick="navigate('batch_print')">🖨️ Batch Print</button>` : ''}</div>
  </div>
  <div class="filter-bar card" style="margin-bottom:16px;">
    <label style="font-size:12px;font-weight:600;color:var(--text-muted);">Filter by Class</label>
    <select class="input" style="width:200px;" onchange="currentClass=this.value;render();">
      <option value="">All Classes</option>
      ${visibleClasses().map(c=>`<option value="${c}" ${filterClass===c?'selected':''}>${c}</option>`).join('')}
    </select>
    ${filterClass ? `
      <button class="btn btn-secondary btn-sm" onclick="downloadScoreSheet('${filterClass.replace(/'/g,"\\'")}')" title="Excel sheet with every student's Admission No and a column for each subject">⬇ Excel Score Sheet</button>
      <button class="btn btn-primary btn-sm" ${settings.isHistoricalSession ? 'disabled title="Read-only while viewing an archived session"' : ''} onclick="openScoreImport('${filterClass.replace(/'/g,"\\'")}')">⬆ Import Scores</button>
      <input id="score-file" type="file" accept=".xlsx" style="display:none;" onchange="handleScoreFile(this)" />`
      : `<span style="font-size:12px;color:var(--text-muted);">Choose a class to download or import its Excel score sheet.</span>`}
  </div>
  <div class="card" style="padding:0;overflow:hidden;">
    <table class="data-table">
      <thead>
        <tr>
          <th>Student</th><th>Class</th><th>Avg</th><th>Rank</th><th>Grade Dist.</th><th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.map(s => {
          const r = DB.getResult(s.id, settings.session, settings.term);
          const rk = classRankings[s.id];
          const avgDisplay = r ? computeStudentAvg(s, r).toFixed(2) : null;
          let gradeDistHTML;
          if (!r) {
            gradeDistHTML = '<span style="color:var(--text-muted);">Not entered</span>';
          } else if (isCrecheClass(s.classId)) {
            const allSubjects = getCrecheSections(s.classId).sections.flatMap(sec=>sec.skills);
            const { count } = computeCrecheResult(r.scores||{}, allSubjects);
            gradeDistHTML = `<span style="color:var(--text-muted);">${count}/${allSubjects.length} rated</span>`;
          } else {
            const subjects = CLASS_SUBJECTS[s.classId]||[];
            const computed = computeResult(r.scores||{}, subjects);
            gradeDistHTML = Object.entries(computed.gradeCounts).filter(([,n])=>n>0).map(([g,n])=>`<span style="margin-right:4px;font-weight:600;">${g}:${n}</span>`).join('');
          }
          return `<tr>
            <td style="font-weight:600;">${s.name}${s.admissionNo ? `<div style="font-size:11px;font-weight:500;color:var(--text-muted);">${escapeHtml(s.admissionNo)}</div>` : ''}</td>
            <td><span class="badge">${s.classId}</span></td>
            <td style="font-weight:700;color:#1a6e3c;">${avgDisplay !== null ? avgDisplay : '—'}</td>
            <td style="font-weight:700;">${rk && r ? getOrdinal(rk.rank) : '—'}</td>
            <td style="font-size:11px;">
              ${gradeDistHTML}
            </td>
            <td>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-${r?'secondary':'primary'} btn-sm" onclick="editStudentId='${s.id}';navigate('enter_result');">${r?'Edit':'Enter'}</button>
                ${r ? `<button class="btn btn-ghost btn-sm" onclick="previewStudentId='${s.id}';previewReturnPage='results';navigate('preview_result');">Preview</button>
                       ${isAdmin() ? `<button class="btn btn-ghost btn-sm" onclick="shareResult('${s.id}')">🔗 Share</button>` : ''}
                       ${isAdmin() ? `<button class="btn btn-ghost btn-sm" onclick="printResult('${s.id}')">🖨️ Print</button>` : ''}` : ''}
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
  </div>`;
}

// ── EXCEL SCORE SHEETS ───────────────────────────────────────
// Download a class sheet → teacher fills in CA/Exam → upload → preview → import.
// Students are matched by Admission No on the server; nothing is saved until
// the teacher confirms the preview.
let _scoreImport = null; // { classId, file }

function flashToast(msg, isError) {
  const t = document.createElement('div');
  t.style.cssText = `position:fixed;bottom:24px;right:24px;background:${isError ? '#b91c1c' : '#1a6e3c'};color:white;padding:12px 20px;border-radius:8px;font-size:13px;font-weight:600;z-index:10001;box-shadow:0 4px 20px rgba(0,0,0,0.2);max-width:360px;`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

async function downloadScoreSheet(classId) {
  const st = DB.getSettings();
  const qs = `classId=${encodeURIComponent(classId)}&session=${encodeURIComponent(st.session)}&term=${encodeURIComponent(st.term)}`;
  try {
    await API.download('/api/scores/template?' + qs, 'scores.xlsx');
    flashToast('📥 Score sheet downloaded');
  } catch (e) { alert(e.message || 'Could not download the score sheet.'); }
}

function openScoreImport(classId) {
  _scoreImport = { classId, file: null };
  const input = document.getElementById('score-file');
  if (input) { input.value = ''; input.click(); }
}

function handleScoreFile(input) {
  const f = input.files && input.files[0];
  if (!f || !_scoreImport) return;
  if (!/\.xlsx$/i.test(f.name)) { alert('Please choose the Excel (.xlsx) score sheet you downloaded from the portal.'); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = async () => {
    _scoreImport.file = String(reader.result).split(',')[1] || '';
    input.value = '';
    flashToast('Checking the sheet…');
    try {
      const out = await API.post('/api/scores/import', { classId: _scoreImport.classId, file: _scoreImport.file, dryRun: true });
      showScoreImportReport(out.report);
    } catch (e) { alert(e.message || 'Could not read that file.'); }
  };
  reader.readAsDataURL(f);
}

function closeScoreImportModal() { const m = document.getElementById('score-import-modal'); if (m) m.remove(); }

function showScoreImportReport(rep) {
  closeScoreImportModal();
  const t = rep.totals;
  const box = (n, label, color) => `<div style="flex:1;min-width:90px;text-align:center;padding:10px 6px;border-radius:8px;background:${color}15;border:1px solid ${color}40;">
      <div style="font-size:22px;font-weight:800;color:${color};">${n}</div><div style="font-size:11px;color:#555;">${label}</div></div>`;
  const errRows = rep.errors.slice(0, 100).map(e => `<tr><td style="padding:4px 8px;white-space:nowrap;">Row ${e.row}</td><td style="padding:4px 8px;white-space:nowrap;">${escapeHtml(e.admissionNo || '—')}</td><td style="padding:4px 8px;">${escapeHtml(e.message)}</td></tr>`).join('');
  const prevRows = rep.previews.slice(0, 8).map(p => `<div style="font-size:12px;padding:2px 0;">${escapeHtml(p.name)} <span style="color:var(--text-muted);">· ${escapeHtml(p.admissionNo || '')} · ${p.changes} score${p.changes===1?'':'s'} ${p.isNew ? '(new result)' : 'changed'}</span></div>`).join('');
  const html = `
  <div id="score-import-modal" style="position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;">
    <div class="card" style="width:640px;max-width:100%;max-height:90vh;overflow:auto;padding:24px;">
      <h3 style="margin:0 0 4px;color:#1a6e3c;">Import preview</h3>
      <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px;"><strong>${escapeHtml(rep.classId)}</strong> · ${escapeHtml(rep.session)} · ${escapeHtml(rep.term)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        ${box(t.willUpdate, 'will be updated', '#1a6e3c')}
        ${box(t.unchanged, 'no change', '#6b7280')}
        ${box(t.skipped, 'skipped (errors)', t.skipped ? '#b91c1c' : '#6b7280')}
      </div>
      ${rep.warnings.map(w => `<div style="font-size:12.5px;background:#fff7ed;border-left:4px solid #c2410c;padding:8px 12px;margin-bottom:8px;color:#7c2d12;">⚠️ ${escapeHtml(w)}</div>`).join('')}
      ${t.willUpdate ? `<div style="margin-bottom:12px;"><div style="font-size:12px;font-weight:700;color:#1a6e3c;margin-bottom:4px;">Will be saved${rep.previews.length > 8 ? ` (first 8 of ${rep.previews.length})` : ''}</div>${prevRows}</div>` : ''}
      ${t.skipped ? `<div style="margin-bottom:12px;"><div style="font-size:12px;font-weight:700;color:#b91c1c;margin-bottom:4px;">These rows will NOT be imported — fix them in Excel and upload again${rep.errors.length > 100 ? ` (first 100 of ${rep.errors.length})` : ''}</div>
        <div style="max-height:170px;overflow:auto;border:1px solid #fecaca;border-radius:6px;"><table style="width:100%;font-size:12px;border-collapse:collapse;">${errRows}</table></div></div>` : ''}
      ${rep.notInSheet.length ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">${rep.notInSheet.length} student(s) in this class were not in the sheet or had no scores and are left untouched.</div>` : ''}
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:8px;">
        <button class="btn btn-ghost" onclick="closeScoreImportModal()">${t.willUpdate ? 'Cancel' : 'Close'}</button>
        ${t.willUpdate ? `<button id="score-import-go" class="btn btn-primary" onclick="confirmScoreImport()">Import ${t.willUpdate} student${t.willUpdate===1?'':'s'}</button>` : ''}
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
}

async function confirmScoreImport() {
  if (!_scoreImport || !_scoreImport.file) return;
  const btn = document.getElementById('score-import-go');
  if (btn) { btn.disabled = true; btn.textContent = 'Importing…'; }
  try {
    const out = await API.post('/api/scores/import', { classId: _scoreImport.classId, file: _scoreImport.file, dryRun: false });
    DB._results = await API.get('/api/results'); // refresh so the list shows the new averages
    closeScoreImportModal();
    _scoreImport = null;
    render();
    flashToast(`✅ ${out.report.applied} result${out.report.applied===1?'':'s'} imported`);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Try again'; }
    alert(e.message || 'Import failed.');
  }
}

// ── ENTER RESULT ─────────────────────────────────────────────
function renderEnterResult() {
  const settings = DB.getSettings();
  const student = DB.getStudent(editStudentId);
  if (!student) { navigate('results'); return ''; }
  const subjects = CLASS_SUBJECTS[student.classId]||[];
  // Use per-entry session/term — default to global settings but allow override
  const entrySession = window._entrySession || settings.session;
  const entryTerm    = window._entryTerm    || settings.term;
  const existing = DB.getResult(student.id, entrySession, entryTerm) || { scores:{}, teacherComment:'', principalComment:'' };

  // ── Route to Creche form FIRST — before score computation ──
  if (isCrecheClass(student.classId)) {
    return renderCrecheEntryForm(student, existing, entrySession, entryTerm);
  }

  const { rows, totalCA, totalExam, totalScore, count, avg, gradeCounts } = computeResult(existing.scores, subjects);

  const subjectRows = rows.map((r,i) => {
    const rowBg = i%2===0 ? '#f5f5f5' : '#ffffff';
    return `<tr style="background:${rowBg};">
      <td style="text-align:left;padding:6px 10px;font-weight:500;color:#111;">${r.sub}</td>
      <td style="padding:5px 8px;">
        <input type="number" class="score-inp" min="0" max="40" data-sub="${r.sub}" data-type="ca"
          value="${existing.scores[r.sub]?.ca??''}" placeholder="0-40"
          style="width:64px;text-align:center;padding:4px 6px;border:1.5px solid #aaa;border-radius:6px;background:#fff;color:#111;font-size:14px;" />
      </td>
      <td style="padding:5px 8px;">
        <input type="number" class="score-inp" min="0" max="60" data-sub="${r.sub}" data-type="exam"
          value="${existing.scores[r.sub]?.exam??''}" placeholder="0-60"
          style="width:64px;text-align:center;padding:4px 6px;border:1.5px solid #aaa;border-radius:6px;background:#fff;color:#111;font-size:14px;" />
      </td>
      <td class="comp-total" data-sub="${r.sub}" style="font-weight:700;color:#111;">${r.total}</td>
      <td class="comp-grade" data-sub="${r.sub}" style="font-weight:700;color:${r.color||'#111'};">${r.grade}</td>
      <td class="comp-remark" data-sub="${r.sub}" style="color:#111;">${r.remark}</td>
    </tr>`;
  }).join('');

  return `
  <div class="page-header">
    <h1 class="page-title">Enter Result</h1>
    <button class="btn btn-ghost" onclick="navigate('results')">← Back</button>
  </div>

  <div class="result-entry-header card" style="margin-bottom:16px;">
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
      ${student.passport ? `<img src="${student.passport}" style="width:56px;height:64px;object-fit:cover;border-radius:6px;border:2px solid #55A845;" />` : `<div style="width:56px;height:64px;background:#e8f5e9;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:28px;">👤</div>`}
      <div style="flex:1;min-width:200px;">
        <div style="font-size:18px;font-weight:700;margin-bottom:${student.admissionNo ? '2px' : '8px'};">${student.name} &nbsp;<span style="font-size:13px;font-weight:500;color:var(--text-muted);">${student.classId}</span></div>
        ${student.admissionNo ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Adm. No: <strong>${escapeHtml(student.admissionNo)}</strong></div>` : ''}
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <div class="form-group">
            <label>Session</label>
            <input id="entry-session" type="text" class="input" style="width:120px;"
              value="${entrySession}"
              onchange="window._entrySession=this.value;reloadEntryResult();" />
          </div>
          <div class="form-group">
            <label>Term</label>
            <select id="entry-term" class="input" style="width:130px;"
              onchange="window._entryTerm=this.value;reloadEntryResult();">
              ${TERMS.map(t=>`<option value="${t}" ${entryTerm===t?'selected':''}>${t}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px;">
    <div style="padding:12px 16px;background:#55A845;color:white;font-weight:600;font-size:13px;display:flex;justify-content:space-between;align-items:center;">
      <span>Scores Entry — ${subjects.length} Subjects</span>
      <span id="entry-progress" style="font-size:12px;">${count}/${subjects.length} entered</span>
    </div>
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#6ab55a;color:white;">
            <th style="text-align:left;padding:8px 10px;width:35%;">Subject</th>
            <th>CA <small>/40</small></th>
            <th>Exam <small>/60</small></th>
            <th>Total</th>
            <th>Grade</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody id="scores-body">${subjectRows}</tbody>
        <tfoot>
          <tr style="background:#1a6e3c;color:white;font-weight:bold;">
            <td style="padding:6px 10px;">Total</td>
            <td id="foot-ca" style="text-align:center;">${totalCA||''}</td>
            <td id="foot-exam" style="text-align:center;">${totalExam||''}</td>
            <td id="foot-total" style="text-align:center;">${totalScore||''}</td>
            <td colspan="2" id="foot-avg" style="text-align:center;">Avg: ${avg}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>

  <div class="card" style="margin-bottom:16px;">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
      <div class="form-group" style="grid-column:1/-1;">
        <label>Teacher's Comment <span style="font-weight:400;color:var(--text-muted);text-transform:none;">(leave blank for auto-generated based on average)</span></label>
        <input id="r-teacher" type="text" class="input" value="${existing.teacherComment||''}" placeholder="Auto-generated from average score — or type to override" />
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label>${schoolOfClass(student.classId).headTitle}'s Comment <span style="font-weight:400;color:var(--text-muted);text-transform:none;">(leave blank for auto-generated)</span></label>
        <input id="r-principal" type="text" class="input" value="${existing.principalComment||''}" placeholder="Auto-generated from average score — or type to override" />
      </div>
      <div class="form-group">
        <label>Days Attended</label>
        <input id="r-days" type="number" class="input" value="${student.daysAttended||''}" placeholder="${settings.daysInSchool||'e.g. 60'}" />
      </div>
    </div>
  </div>

  <div style="display:flex;gap:12px;">
    <button class="btn btn-primary" onclick="saveResult()">💾 Save Result</button>
    <button class="btn btn-secondary" onclick="saveAndPreview()">👁 Save & Preview</button>
    <button class="btn btn-ghost" onclick="navigate('results')">Cancel</button>
  </div>`;
}

// ── PREVIEW RESULT ────────────────────────────────────────────
let previewReturnPage = 'results';
function previewGraduatedResult(studentId, session, term) {
  window._entrySession = session;
  window._entryTerm = term;
  previewStudentId = studentId;
  previewReturnPage = 'graduated';
  navigate('preview_result');
}
function renderPreviewResult() {
  const settings = DB.getSettings();
  const student = DB.getStudent(previewStudentId);
  if (!student) { navigate('results'); return ''; }
  // Try current entry session/term first, then fall back to settings
  const previewSess = window._entrySession || settings.session;
  const previewTerm = window._entryTerm    || settings.term;
  const result = DB.getResult(student.id, previewSess, previewTerm)
              || DB.getResult(student.id, settings.session, settings.term);
  if (!result) { navigate('results'); return ''; }

  // Compute rank using result's own session/term
  const clsStudents = DB.getStudents().filter(s=>s.classId===student.classId);
  const ranked = clsStudents.map(s => {
    const r = DB.getResult(s.id, result.session, result.term);
    return { id:s.id, avg: computeStudentAvg(s, r) };
  }).sort((a,b)=>b.avg-a.avg);
  const rank = ranked.findIndex(s=>s.id===student.id)+1;

  const html = isCrecheClass(student.classId)
    ? buildCrecheResultHTML(student, result, rank, clsStudents.length)
    : buildResultHTML(student, result, rank, clsStudents.length, false);

  const backPage = previewReturnPage;
  return `
  <div class="page-header">
    <h1 class="page-title">Result Preview — ${student.name}</h1>
    <div style="display:flex;gap:8px;">
      <button class="btn btn-ghost" onclick="window._entrySession=null;window._entryTerm=null;navigate('${backPage}');">← Back</button>
      ${isAdmin() ? `<button class="btn btn-secondary" onclick="shareResult('${student.id}')">🔗 Share Link</button>` : ''}
      ${isAdmin() ? `<button class="btn btn-primary" onclick="printResult('${student.id}','${result.session}','${result.term}')">🖨️ Print</button>` : ''}
    </div>
  </div>
  <div class="card" style="padding:0;overflow:hidden;">
    <iframe id="result-frame" style="width:100%;height:900px;border:none;" srcdoc="${html.replace(/"/g,'&quot;')}"></iframe>
  </div>`;
}

// ── PUBLIC RESULT (shareable) ─────────────────────────────────
function renderPublicResult() {
  // Data pre-loaded by checkShareToken
  const student = window._shareStudent;
  const result  = window._shareResult;
  if (!student || !result) return `<div style="text-align:center;padding:60px;font-family:Arial;"><h2>Invalid or expired link.</h2></div>`;
  const t = { studentId: student.id, session: result.session, term: result.term };
  if (!student || !result) return `<div style="text-align:center;padding:60px;font-family:Arial;"><h2>Result not found.</h2></div>`;

  const clsStudents = DB.getStudents().filter(s=>s.classId===student.classId);
  const ranked = clsStudents.map(s => {
    const r = DB.getResult(s.id, t.session, t.term);
    return {id:s.id, avg: computeStudentAvg(s, r)};
  }).sort((a,b)=>b.avg-a.avg);
  const rank = ranked.findIndex(s=>s.id===student.id)+1;

  const html = isCrecheClass(student.classId)
    ? buildCrecheResultHTML(student, result, rank, clsStudents.length)
    : buildResultHTML(student, result, rank, clsStudents.length, false);
  document.open(); document.write(html); document.close();
  return '';
}

// ── SETTINGS ─────────────────────────────────────────────────
function renderSettings() {
  const s = DB.getSettings();
  return `
  <div class="page-header">
    <h1 class="page-title">Settings</h1>
  </div>

  ${s.isHistoricalSession ? `
  <div class="card" style="margin-bottom:20px;max-width:900px;padding:14px 18px;background:#fff7ed;border-left:4px solid #c2410c;">
    <div style="font-size:13px;color:#7c2d12;">
      📅 <strong>Academic Session "${s.session}" is archived</strong> — this is exactly the class and status every student actually had during that session. Students, Results, Dashboard and printing all show this historical view, and student records are read-only while you're here. Type the live/current session below and hit Save to go back to normal work.
    </div>
  </div>` : ''}

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;max-width:900px;">

    <div class="card">
      <h3 style="margin-bottom:16px;color:#55A845;font-size:14px;border-bottom:2px solid #e8f5e9;padding-bottom:8px;">📚 Academic Settings</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
        <div class="form-group">
          <label>Academic Session</label>
          <input id="set-session" type="text" class="input" value="${s.session}" />
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Typing a session that's already been closed by a promotion switches the whole app to a read-only view of that session.</div>
        </div>
        <div class="form-group">
          <label>Current Term</label>
          <select id="set-term" class="input">
            ${TERMS.map(t=>`<option value="${t}" ${s.term===t?'selected':''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>School Days This Term</label>
          <input id="set-days" type="number" class="input" value="${s.daysInSchool}" placeholder="e.g. 65" />
        </div>
        <div class="form-group">
          <label>Next Resumption Date</label>
          <input id="set-resumption" type="date" class="input" value="${s.resumptionDate}" />
        </div>
        <div class="form-group">
          <label>Principal's Name</label>
          <input id="set-principal" type="text" class="input" value="${s.principalName}" />
        </div>
        <div class="form-group">
          <label>School Motto</label>
          <input id="set-motto" type="text" class="input" value="${s.schoolMotto}" />
        </div>
      </div>
      <button class="btn btn-primary" style="margin-top:18px;" onclick="saveSettings()">💾 Save Settings</button>
    </div>

    <div class="card">
      <h3 style="margin-bottom:16px;color:#55A845;font-size:14px;border-bottom:2px solid #e8f5e9;padding-bottom:8px;">🖼️ Branding</h3>

      <div class="form-group" style="margin-bottom:20px;">
        <label>College Stamp &amp; Signature</label>
        <div style="display:flex;align-items:center;gap:14px;margin-top:6px;">
          <div id="stamp-preview" style="width:90px;height:90px;border:2px dashed #55A845;border-radius:50%;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#f0fdf4;flex-shrink:0;">
            ${s.stampImage
              ? `<img src="${s.stampImage}" style="width:100%;height:100%;object-fit:contain;" />`
              : '<span style="font-size:28px;">🔏</span>'}
          </div>
          <div>
            <input id="stamp-file" type="file" accept="image/*" style="display:none;" onchange="previewStamp(this)" />
            <button class="btn btn-secondary btn-sm" onclick="document.getElementById('stamp-file').click()">Upload Stamp</button>
            ${s.stampImage ? `<button class="btn btn-ghost btn-sm" style="margin-top:6px;display:block;color:#dc2626;" onclick="clearStamp()">Remove</button>` : ''}
            <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">PNG with transparent background works best.<br/>Appears on College result sheets only.</div>
          </div>
        </div>
      </div>

      ${renderImageUpload('primaryStampImage', 'Nursery &amp; Primary Stamp', s.primaryStampImage,
        SCHOOLS.primary.logo, 'Appears on Nursery &amp; Primary result sheets.<br/>The school logo is used until you upload another stamp.')}

      ${renderImageUpload('headmistressSignature', "Headmistress's Signature", s.headmistressSignature,
        '', 'PNG with transparent background works best.<br/>Appears beside the Nursery &amp; Primary stamp.')}

      <div class="form-group" style="margin-top:20px;">
        <label>Bursar Signature Image</label>
        <div style="display:flex;align-items:center;gap:14px;margin-top:6px;">
          <div id="bursar-sig-preview" style="width:180px;height:60px;border:2px dashed #55A845;border-radius:6px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#f0fdf4;flex-shrink:0;">
            ${s.bursarSignature
              ? `<img src="${s.bursarSignature}" style="width:100%;height:100%;object-fit:contain;object-position:bottom;" />`
              : '<span style="font-size:11px;color:#888;">No signature yet</span>'}
          </div>
          <div>
            <input id="bursar-sig-file" type="file" accept="image/*" style="display:none;" onchange="previewBursarSig(this)" />
            <button class="btn btn-secondary btn-sm" onclick="document.getElementById('bursar-sig-file').click()">Upload Signature</button>
            ${s.bursarSignature ? `<button class="btn btn-ghost btn-sm" style="margin-top:6px;display:block;color:#dc2626;" onclick="clearBursarSig()">Remove</button>` : ''}
            <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">PNG with transparent background works best.<br/>Appears on receipts as the bursar's authorised signature.</div>
          </div>
        </div>
      </div>

      <div class="form-group">
        <label>School Logo</label>
        <div style="display:flex;align-items:center;gap:14px;margin-top:6px;">
          <div style="width:72px;height:72px;border:2px solid #55A845;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#f0fdf4;flex-shrink:0;">
            ${(typeof SCHOOL_LOGO !== 'undefined' && SCHOOL_LOGO)
              ? `<img src="${SCHOOL_LOGO}" style="width:100%;height:100%;object-fit:contain;" />`
              : '<span style="font-size:22px;">🏫</span>'}
          </div>
          <div style="font-size:12px;color:var(--text-muted);">Criterion Amazing College logo is embedded and appears top-left on every result sheet.</div>
        </div>
      </div>

      <div style="margin-top:20px;padding:12px;background:#f0fdf4;border-radius:8px;border-left:3px solid #55A845;">
        <div style="font-size:12px;font-weight:600;color:#1a6e3c;margin-bottom:4px;">💬 Auto-Comments</div>
        <div style="font-size:12px;color:#2d6a4f;">Teacher, Headmistress and Principal comments are automatically generated based on each student's average score. You can still override them manually when entering results.</div>
      </div>
    </div>

    <div class="card" style="grid-column:1/-1;">
      <h3 style="margin-bottom:16px;color:#55A845;font-size:14px;border-bottom:2px solid #e8f5e9;padding-bottom:8px;">🎓 New Session &amp; Promotion</h3>
      <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px;line-height:1.6;">
        When the school year ends and a new session begins, use this to advance every student in one go.
        <ul style="margin:10px 0 0 18px;padding:0;">
          <li>Students marked <strong>Repeat</strong> (see each student's Edit page) stay in their current class and switch back to Active.</li>
          <li><strong>Primary 4</strong> is a fork the system can't decide for you — those students are skipped here. Afterwards, open each one and set their class to <strong>Primary 5</strong> (continuing) or <strong>J.S.S 1</strong> (moving up, which also records them as having completed Primary School).</li>
          <li><strong>J.S.S 3</strong> students move up to <strong>S.S 1</strong> automatically and are recorded as having completed Junior Secondary — they remain active students, just now in Senior Secondary.</li>
          <li>Students in the top class (${ALL_CLASSES[ALL_CLASSES.length-1] || '—'}) are marked <strong>Graduated</strong> and keep their class for records.</li>
          <li>Students already <strong>Graduated</strong> are left untouched.</li>
          <li>Everyone else moves up to the next class.</li>
        </ul>
        <div style="margin-top:10px;">All of the above — Primary and Junior Secondary completions included — show up in the <a href="#" onclick="navigate('graduated');return false;">Graduated tab</a>, alongside students who've fully left the school.</div>
      </div>
      ${s.isHistoricalSession
        ? `<button class="btn btn-primary" disabled title="Switch back to the live session first">🎓 Promote Students & Start New Session</button>
           <div style="font-size:11px;color:#c2410c;margin-top:6px;">Disabled while viewing an archived session — switch Settings back to the current session first.</div>`
        : `<button class="btn btn-primary" onclick="showPromotionModal()">🎓 Promote Students &amp; Start New Session</button>`
      }
    </div>

    <div class="card" style="grid-column:1/-1;">
      <h3 style="margin-bottom:16px;color:#55A845;font-size:14px;border-bottom:2px solid #e8f5e9;padding-bottom:8px;">🕰️ Reconstruct a Past Session (One-Time)</h3>
      <div style="font-size:13px;color:var(--text-muted);margin-bottom:14px;line-height:1.6;">
        Only needed once: if you already promoted students to a new session <em>before</em> this history feature existed, the session you promoted <em>from</em> has no archived record yet — typing it into Academic Session above would just show today's live data, not what you actually had back then.
        <br/><br/>
        This works it out from your current roster instead, by reversing exactly one promotion step: every graduated student is put back in ${ALL_CLASSES[ALL_CLASSES.length-1] || 'the top class'}, and everyone else goes back to whatever class came right before their current one (using the class list as it stood at the time — so today's J.S.S 1 students land back in Primary 4, since Primary 5 didn't exist yet). Any student who joined after that promotion is correctly left out.
        <br/><br/>
        It can only be run once per session, and it never touches your live/current data — only the archived view of the session you name.
      </div>
      <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">
        <div class="form-group" style="margin-bottom:0;">
          <label>Session to reconstruct</label>
          <input id="backfill-session" type="text" class="input" placeholder="e.g. 2025/2026" />
        </div>
        <button class="btn btn-secondary" onclick="backfillPreviousSession()">🕰️ Reconstruct This Session</button>
      </div>
    </div>

  </div>

  <!-- Promotion Modal -->
  <div id="promotion-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:440px;padding:28px;">
      <h3 style="margin-bottom:10px;color:#1a6e3c;">🎓 Start New Session</h3>
      <p style="font-size:13px;color:#555;margin-bottom:16px;">This will move every student's class forward, apply repeat/graduation rules, and update the current session. This cannot be undone automatically — double check any students needing to repeat are marked before continuing.</p>
      <div class="form-group" style="margin-bottom:20px;">
        <label>New Academic Session</label>
        <input id="promo-session" type="text" class="input" placeholder="e.g. ${nextSessionGuess(s.session)}" value="${nextSessionGuess(s.session)}" />
      </div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" onclick="runPromotion()">✅ Confirm &amp; Promote</button>
        <button class="btn btn-ghost" onclick="document.getElementById('promotion-modal').style.display='none'">Cancel</button>
      </div>
    </div>
  </div>`;
}

// Best-effort guess of the next session string from something like "2024/2025" → "2025/2026".
function nextSessionGuess(current) {
  const m = /^(\d{4})\s*\/\s*(\d{4})$/.exec((current || '').trim());
  if (m) {
    const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
    return `${a + 1}/${b + 1}`;
  }
  return current || '';
}

function showPromotionModal() {
  document.getElementById('promotion-modal').style.display = 'flex';
}

let _promotionInFlight = false; // belt-and-suspenders guard against double-submit

async function runPromotion() {
  if (_promotionInFlight) return; // a promote request is already running — ignore extra clicks

  const newSession = document.getElementById('promo-session')?.value.trim();
  if (!newSession) { alert('Please enter the new academic session.'); return; }
  if (!confirm(`Promote every student and start the "${newSession}" session? This cannot be undone automatically.`)) return;

  _promotionInFlight = true;
  const btn = document.querySelector('#promotion-modal .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Promoting…'; }
  try {
    // The server now promotes AND advances Settings to newSession in one
    // atomic transaction — it also refuses if newSession is the session
    // already sitting in Settings, so re-submitting (double-click, or
    // re-opening this modal and confirming again with the same session)
    // can't silently promote the same roster twice.
    const summary = await DB.promoteAllStudents(newSession);
    if (summary.error) throw new Error(summary.error);

    await DB.init(); // refresh students/results/settings caches

    document.getElementById('promotion-modal').style.display = 'none';
    alert(
      `New session "${newSession}" started.\n\n` +
      `⬆️ Promoted: ${summary.promoted}\n` +
      `🔁 Repeating (stayed in class): ${summary.repeated}\n` +
      `🎓 Graduated: ${summary.graduated}\n` +
      (summary.needsDecision > 0 ? `🧭 Needs your decision (Primary 4 → Primary 5 or J.S.S 1): ${summary.needsDecision}\n` : '') +
      `➖ Unchanged: ${summary.skipped}` +
      (summary.graduated > 0 || summary.needsDecision > 0 ? `\n\nCheck the Graduated tab for the full record, and don't forget to place any Primary 4 students still waiting on a decision.` : '')
    );
    navigate((summary.graduated > 0 || summary.needsDecision > 0) ? 'graduated' : 'students');
  } catch (e) {
    alert('Promotion failed: ' + e.message);
  } finally {
    _promotionInFlight = false;
    if (btn) { btn.disabled = false; btn.textContent = '✅ Confirm & Promote'; }
  }
}

async function backfillPreviousSession() {
  const oldSession = document.getElementById('backfill-session')?.value.trim();
  if (!oldSession) { alert('Please enter the session to reconstruct (e.g. 2025/2026).'); return; }
  if (!confirm(
    `Reconstruct "${oldSession}" from your current student data?\n\n` +
    `Every graduated student will be recorded as having been active in ${ALL_CLASSES[ALL_CLASSES.length-1] || 'the top class'}, and everyone else will be placed one class back from where they are now (today's J.S.S 1 students → Primary 4). This can only be done once for this session.`
  )) return;

  try {
    const res = await API.post('/api/students/backfill-previous-session', { session: oldSession });
    alert(
      `Reconstructed "${oldSession}" — ${res.created} of ${res.total} student(s) recorded.` +
      (res.skippedNoPrevious > 0 ? `\n${res.skippedNoPrevious} student(s) skipped (they hadn't joined the school yet).` : '') +
      `\n\nSwitch Academic Session to "${oldSession}" above and Save to view it.`
    );
    document.getElementById('backfill-session').value = '';
  } catch (e) {
    alert(e.message || 'Could not reconstruct that session.');
  }
}

// Upload box for a branding image stored in Settings under `key`.
// `fallback` is shown (and printed) while nothing has been uploaded.
function renderImageUpload(key, label, value, fallback, hint) {
  const src = value || fallback;
  return `
      <div class="form-group" style="margin-top:20px;">
        <label>${label}</label>
        <div style="display:flex;align-items:center;gap:14px;margin-top:6px;">
          <div style="width:90px;height:90px;border:2px dashed #55A845;border-radius:6px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#f0fdf4;flex-shrink:0;">
            ${src
              ? `<img src="${src}" style="width:100%;height:100%;object-fit:contain;" />`
              : '<span style="font-size:11px;color:#888;text-align:center;">No signature yet</span>'}
          </div>
          <div>
            <input id="file-${key}" type="file" accept="image/*" style="display:none;" onchange="uploadSettingImage('${key}', this)" />
            <button class="btn btn-secondary btn-sm" onclick="document.getElementById('file-${key}').click()">Upload</button>
            ${value ? `<button class="btn btn-ghost btn-sm" style="margin-top:6px;display:block;color:#dc2626;" onclick="saveSettingImage('${key}', '')">Remove</button>` : ''}
            <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">${hint}</div>
          </div>
        </div>
      </div>`;
}

async function saveSettingImage(key, dataUrl) {
  try {
    await DB.saveSettings({ ...DB.getSettings(), [key]: dataUrl });
    render();
  } catch (e) {
    alert(e.message || 'Could not save the image.');
  }
}

function uploadSettingImage(key, input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => saveSettingImage(key, e.target.result);
  reader.readAsDataURL(file);
}

function previewStamp(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const prev = document.getElementById('stamp-preview');
    if (prev) prev.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:contain;" />`;
    window._stampData = e.target.result;
    // Save immediately
    const s = DB.getSettings();
    s.stampImage = e.target.result;
    DB.saveSettings(s).catch(()=>{});
  };
  reader.readAsDataURL(file);
}

function clearStamp() {
  window._stampData = null;
  const s = DB.getSettings();
  s.stampImage = null;
  DB.saveSettings(s).then(() => render());
}

function previewBursarSig(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const prev = document.getElementById('bursar-sig-preview');
    if (prev) prev.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:contain;object-position:bottom;" />`;
    window._bursarSigData = e.target.result;
    const s = DB.getSettings();
    s.bursarSignature = e.target.result;
    DB.saveSettings(s).catch(() => {});
  };
  reader.readAsDataURL(file);
}

function clearBursarSig() {
  window._bursarSigData = null;
  const s = DB.getSettings();
  s.bursarSignature = null;
  DB.saveSettings(s).then(() => render());
}

// Quick session/term switch from the Students page filter bar — same
// underlying save as the Settings page, just triggered inline.
async function quickChangeSession(value) {
  const s = DB.getSettings();
  s.session = value.trim();
  try {
    await DB.saveSettings(s);
    await DB.init(); // re-resolve students/results/milestones for the (possibly historical) session
    render();
  } catch (e) {
    alert(e.message || 'Could not change session.');
    render(); // revert the input back to the real saved value
  }
}
async function quickChangeTerm(value) {
  const s = DB.getSettings();
  s.term = value;
  try {
    await DB.saveSettings(s);
    await DB.init();
    render();
  } catch (e) {
    alert(e.message || 'Could not change term.');
    render();
  }
}

async function saveSettings() {
  const existing = DB.getSettings();
  const s = {
    session:       document.getElementById('set-session')?.value.trim(),
    term:          document.getElementById('set-term')?.value,
    daysInSchool:  document.getElementById('set-days')?.value,
    resumptionDate:document.getElementById('set-resumption')?.value,
    principalName: document.getElementById('set-principal')?.value.trim(),
    schoolMotto:   document.getElementById('set-motto')?.value.trim(),
    stampImage:    window._stampData || existing.stampImage || null,
    primaryStampImage:     existing.primaryStampImage || '',
    headmistressSignature: existing.headmistressSignature || '',
    bursarSignature: window._bursarSigData || existing.bursarSignature || null,
  };
  try {
    await DB.saveSettings(s);
    window._stampData = null;
    window._bursarSigData = null;
    // Session/term changed — students, results and milestones all need to be
    // re-resolved for whatever session/term is now current (live or archived).
    await DB.init();
    render();
    // Show toast
    const toast = document.createElement('div');
    toast.style.cssText = 'position:fixed;bottom:24px;right:24px;background:#1a6e3c;color:white;padding:12px 20px;border-radius:8px;font-size:13px;font-weight:600;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.2);';
    toast.textContent = DB.getSettings().isHistoricalSession
      ? `📅 Now viewing archived session "${s.session}" (read-only)`
      : '✓ Settings saved!';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
  } catch (e) {
    alert(e.message || 'Could not save settings.');
  }
}

// ── RESULT ACTIONS ────────────────────────────────────────────
async function saveResult(andPreview=false) {
  const settings = DB.getSettings();
  const student  = DB.getStudent(editStudentId);
  if (!student) return;
  const subjects = CLASS_SUBJECTS[student.classId]||[];
  const scores = {};
  document.querySelectorAll('.score-inp').forEach(inp => {
    const sub  = inp.dataset.sub;
    const type = inp.dataset.type;
    if (!scores[sub]) scores[sub] = {};
    scores[sub][type] = inp.value;
  });
  const days = document.getElementById('r-days')?.value;
  // Update days attended on student
  const students = DB.getStudents();
  const si = students.findIndex(s=>s.id===editStudentId);
  if (si>=0) students[si].daysAttended = days;
  if (si >= 0) await DB.saveStudent({ ...students[si], daysAttended: days });

  const saveSession = document.getElementById('entry-session')?.value || settings.session;
  const saveTerm    = document.getElementById('entry-term')?.value    || settings.term;
  await DB.saveResult({
    studentId:        student.id,
    session:          saveSession,
    term:             saveTerm,
    scores,
    teacherComment:   document.getElementById('r-teacher')?.value||'',
    principalComment: document.getElementById('r-principal')?.value||'',
  });
  // Reset entry overrides after save
  window._entrySession = null;
  window._entryTerm    = null;
  if (andPreview) { previewStudentId = editStudentId; previewReturnPage='results'; navigate('preview_result'); }
  else { navigate('results'); }
}

function saveAndPreview() { saveResult(true); }

async function reloadEntryResult() {
  // Subjects are scoped per term, so refetch the list for the newly selected
  // session/term before re-rendering — otherwise the sheet would keep
  // showing whichever term's subjects happened to be loaded last.
  await loadClassSubjects(window._entrySession, window._entryTerm);
  navigate('enter_result');
}

function printResult(studentId, forSession, forTerm) {
  const settings = DB.getSettings();
  const session  = forSession || settings.session;
  const term     = forTerm    || settings.term;
  const student  = DB.getStudent(studentId);
  const result   = DB.getResult(studentId, session, term);
  if (!student || !result) return;
  const clsStudents = DB.getStudents().filter(s=>s.classId===student.classId);
  // Position only assigned when ALL students in the class have results entered
  const clsWithResults = clsStudents.filter(s => !!DB.getResult(s.id, session, term));
  const allHaveResults = clsWithResults.length === clsStudents.length && clsStudents.length > 0;
  const ranked = clsWithResults.map(s => {
    const r = DB.getResult(s.id, session, term);
    return {id:s.id, avg: computeStudentAvg(s, r)};
  }).sort((a,b)=>b.avg-a.avg);
  const rank = allHaveResults ? ranked.findIndex(s=>s.id===studentId)+1 : 0;
  const html = isCrecheClass(student.classId)
    ? buildCrecheResultHTML(student, result, rank, clsWithResults.length)
    : buildResultHTML(student, result, rank, clsWithResults.length, true);
  const win = window.open('','_blank');
  win.document.write(html);
  win.document.close();
  win.document.title = student.name.trim() + ' - ' + student.classId;
  setTimeout(()=>win.print(), 600);
}

async function shareResult(studentId) {
  const settings = DB.getSettings();
  const token = await DB.createShareToken(studentId, settings.session, settings.term);
  const student = DB.getStudent(studentId);
  const nameSlug = student ? student.name.trim().replace(/\s+/g, '-') : 'result';
  const url = window.location.origin + '/?share=' + token + '&name=' + encodeURIComponent(nameSlug);
  // Copy to clipboard
  navigator.clipboard.writeText(url).catch(()=>{});
  // Show modal
  const modal = document.createElement('div');
  modal.id = 'share-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;display:flex;align-items:center;justify-content:center;';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:12px;padding:24px;max-width:480px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
      <h3 style="margin-bottom:8px;color:#55A845;">🔗 Shareable Link Created</h3>
      <p style="font-size:13px;color:#555;margin-bottom:12px;">Share this link with board members or parents. Anyone with this link can view the result.</p>
      <div style="background:#f5f5f5;border-radius:8px;padding:10px 12px;font-size:12px;word-break:break-all;margin-bottom:16px;border:1px solid #ddd;color:#111;">${url}</div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-primary" onclick="navigator.clipboard.writeText('${url}');this.textContent='✓ Copied!';setTimeout(()=>document.getElementById('share-modal').remove(),800);">📋 Copy Link</button>
        <button class="btn btn-ghost" onclick="document.getElementById('share-modal').remove()">Close</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
}

// ── LIVE SCORE CALCULATION ────────────────────────────────────
function attachPageEvents() {
  document.querySelectorAll('.score-inp').forEach(inp => {
    inp.addEventListener('input', updateLiveScores);
  });
}

function updateLiveScores() {
  const settings = DB.getSettings();
  const student  = DB.getStudent(editStudentId);
  if (!student) return;
  const subjects = CLASS_SUBJECTS[student.classId]||[];
  const scores = {};
  document.querySelectorAll('.score-inp').forEach(inp => {
    const sub=inp.dataset.sub, type=inp.dataset.type;
    if (!scores[sub]) scores[sub]={};
    scores[sub][type]=inp.value;
  });
  let totalCA=0,totalExam=0,totalScore=0,count=0;
  subjects.forEach(sub => {
    const ca   = parseFloat(scores[sub]?.ca)||0;
    const exam = parseFloat(scores[sub]?.exam)||0;
    const total = ca+exam;
    const has = scores[sub]?.ca!==''&&scores[sub]?.ca!==undefined&&scores[sub]?.exam!==''&&scores[sub]?.exam!==undefined;
    if (has) { totalCA+=ca; totalExam+=exam; totalScore+=total; count++; }
    const {grade,remark,color} = getGrade(total);
    const tEl = document.querySelector(`.comp-total[data-sub="${sub}"]`);
    const gEl = document.querySelector(`.comp-grade[data-sub="${sub}"]`);
    const rEl = document.querySelector(`.comp-remark[data-sub="${sub}"]`);
    if (tEl) tEl.textContent = has ? total : '';
    if (gEl) { gEl.textContent = has?grade:''; gEl.style.color=has?color:'inherit'; }
    if (rEl) rEl.textContent = has?remark:'';
  });
  const avg = count>0?(totalScore/count).toFixed(2):'—';
  const fCA=document.getElementById('foot-ca'), fEx=document.getElementById('foot-exam');
  const fTo=document.getElementById('foot-total'), fAv=document.getElementById('foot-avg');
  const prog=document.getElementById('entry-progress');
  if (fCA) fCA.textContent=totalCA||'';
  if (fEx) fEx.textContent=totalExam||'';
  if (fTo) fTo.textContent=totalScore||'';
  if (fAv) fAv.textContent='Avg: '+avg;
  if (prog) prog.textContent=count+'/'+subjects.length+' entered';
}

// ── BOOT ─────────────────────────────────────────────────────
async function boot() {
  if (await checkShareToken()) return;
  const token = API.getToken();
  if (!token) { renderLoginPage(); return; }
  try {
    await DB.init();
    render();
  } catch(e) {
    sessionStorage.removeItem('cc_token');
    sessionStorage.removeItem('cc_role');
    sessionStorage.removeItem('cc_user');
    sessionStorage.removeItem('cc_school');
    renderLoginPage();
  }
}
// Back/forward between Home ↔ school login ↔ admin login (no page reload).
window.addEventListener('popstate', () => { if (!API.getToken()) renderLoginPage(); });
boot();


// ============================================================
// SUBJECT MANAGEMENT (Admin only) — per-class add / edit / remove
// Backed by the class_subjects table via /api/class-subjects.
// ============================================================
function renderSubjects() {
  const classes = ALL_CLASSES;
  if (classes.length === 0) {
    return `<div class="page-header"><h1 class="page-title">Subjects</h1></div>
      <div class="card" style="padding:32px;text-align:center;color:var(--text-muted);">
        No classes are configured yet.
      </div>`;
  }
  if (!subjectsClass || !classes.includes(subjectsClass)) subjectsClass = classes[0];
  const settings = DB.getSettings();
  const curSession = subjectsSession || settings.session;
  const curTerm    = subjectsTerm    || settings.term;
  const subjects = CLASS_SUBJECTS[subjectsClass] || [];

  return `
  <div class="page-header">
    <h1 class="page-title">Subjects</h1>
  </div>

  <div class="card" style="padding:20px;margin-bottom:16px;">
    <div style="display:flex;gap:16px;flex-wrap:wrap;">
      <div class="form-group" style="max-width:340px;margin-bottom:0;">
        <label>Select Class</label>
        <select class="input" onchange="selectSubjectClass(this.value)">
          ${classes.map(c => `<option value="${escapeHtml(c)}" ${c === subjectsClass ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group" style="max-width:160px;margin-bottom:0;">
        <label>Session</label>
        <input type="text" class="input" value="${escapeHtml(curSession)}"
          onchange="selectSubjectTerm(this.value, '${escapeHtml(curTerm).replace(/'/g, "\\'")}')" id="subjects-session-input" />
      </div>
      <div class="form-group" style="max-width:160px;margin-bottom:0;">
        <label>Term</label>
        <select class="input" onchange="selectSubjectTerm(document.getElementById('subjects-session-input').value, this.value)">
          ${TERMS.map(t => `<option value="${t}" ${t === curTerm ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text-muted);margin-top:10px;">
      Changes here apply only to <strong>${escapeHtml(curSession)} · ${escapeHtml(curTerm)}</strong> for this class — other terms keep their own subject lists and are never affected.
    </div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:1px solid var(--border);">
      <div style="font-weight:700;">${escapeHtml(subjectsClass)} <span style="color:var(--text-muted);font-weight:500;">· ${subjects.length} subject${subjects.length === 1 ? '' : 's'}</span></div>
      <button class="btn btn-primary btn-sm" onclick="showSubjectModal()">+ Add Subject</button>
    </div>
    ${subjects.length === 0
      ? `<div style="padding:32px;text-align:center;color:var(--text-muted);">No subjects for this class yet. Add one to get started.</div>`
      : `<table class="data-table">
          <thead><tr>
            <th style="width:56px;">#</th><th>Subject</th><th style="width:170px;"></th>
          </tr></thead>
          <tbody>
            ${subjects.map((s, i) => `
            <tr>
              <td style="color:var(--text-muted);">${i + 1}</td>
              <td style="font-weight:600;">${escapeHtml(s)}</td>
              <td>
                <button class="btn btn-ghost btn-sm" onclick="editSubjectAt(${i})">Edit</button>
                <button class="btn btn-ghost btn-sm" style="color:#dc2626;" onclick="removeSubjectAt(${i})">Remove</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>`}
  </div>

  <!-- Subject Modal (add / edit) -->
  <div id="subject-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:400px;padding:28px;">
      <h3 id="subject-modal-title" style="margin-bottom:6px;color:#1a6e3c;">Add Subject</h3>
      <div id="subject-modal-class" style="font-size:12px;color:var(--text-muted);margin-bottom:18px;"></div>
      <input type="hidden" id="subject-index" value="-1" />
      <div class="form-group" style="margin-bottom:20px;">
        <label>Subject Name</label>
        <input id="subject-name" type="text" class="input" placeholder="e.g. Mathematics"
          onkeydown="if(event.key==='Enter')saveSubject()" />
      </div>
      <div id="subject-error" style="color:#dc2626;font-size:13px;margin-bottom:12px;min-height:16px;"></div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" onclick="saveSubject()">Save</button>
        <button class="btn btn-ghost" onclick="closeSubjectModal()">Cancel</button>
      </div>
    </div>
  </div>`;
}

function selectSubjectClass(cls) {
  subjectsClass = cls;
  navigate('subjects');
}

async function selectSubjectTerm(session, term) {
  subjectsSession = session;
  subjectsTerm    = term;
  await loadClassSubjects(subjectsSession, subjectsTerm);
  navigate('subjects');
}

function showSubjectModal(index = -1) {
  const editing = index >= 0;
  const current = editing ? (CLASS_SUBJECTS[subjectsClass] || [])[index] || '' : '';
  document.getElementById('subject-modal').style.display = 'flex';
  document.getElementById('subject-modal-title').textContent = editing ? 'Edit Subject' : 'Add Subject';
  document.getElementById('subject-modal-class').textContent = 'Class: ' + subjectsClass;
  document.getElementById('subject-index').value = String(index);
  document.getElementById('subject-name').value = current;
  document.getElementById('subject-error').textContent = '';
  setTimeout(() => document.getElementById('subject-name').focus(), 40);
}

function editSubjectAt(index) { showSubjectModal(index); }

function closeSubjectModal() {
  const m = document.getElementById('subject-modal');
  if (m) m.style.display = 'none';
}

async function saveSubject() {
  const idx   = parseInt(document.getElementById('subject-index').value, 10);
  const name  = document.getElementById('subject-name').value.trim();
  const errEl = document.getElementById('subject-error');
  errEl.textContent = '';

  if (!name) { errEl.textContent = 'Subject name is required'; return; }
  const existing = CLASS_SUBJECTS[subjectsClass] || [];
  const dup = existing.some((s, i) => i !== idx && s.toLowerCase() === name.toLowerCase());
  if (dup) { errEl.textContent = 'That subject already exists in this class'; return; }

  const settings = DB.getSettings();
  const session = subjectsSession || settings.session;
  const term    = subjectsTerm    || settings.term;

  try {
    let res;
    if (idx >= 0) {
      const oldName = existing[idx];
      if (oldName === name) { closeSubjectModal(); return; }
      res = await DB.renameClassSubject(subjectsClass, session, term, oldName, name);
    } else {
      res = await DB.addClassSubject(subjectsClass, session, term, name);
    }
    if (res && res.error) { errEl.textContent = res.error; return; }
    await loadClassSubjects(session, term);
    // A rename migrates stored score keys server-side; refresh cached data.
    if (idx >= 0) { DB.invalidate(); await DB.init(); await loadClassSubjects(session, term); }
    closeSubjectModal();
    navigate('subjects');
  } catch (e) {
    errEl.textContent = (e && e.message) || 'Failed to save subject';
  }
}

async function removeSubjectAt(index) {
  const name = (CLASS_SUBJECTS[subjectsClass] || [])[index];
  if (!name) return;

  const settings = DB.getSettings();
  const session = subjectsSession || settings.session;
  const term    = subjectsTerm    || settings.term;

  let message = `Remove "${name}" from ${subjectsClass} for ${session} · ${term}?`;
  try {
    const usage = await DB.classSubjectUsage(subjectsClass, session, term, name);
    if (usage && usage.count > 0) {
      message = `${usage.count} saved result(s) in ${subjectsClass} for ${session} · ${term} have scores recorded for "${name}".\n\n`
        + `Removing it hides this subject from result entry, report cards and printouts for this term only — other terms are unaffected. `
        + `Existing score data is kept in the database but will no longer be shown.\n\nRemove anyway?`;
    }
  } catch (e) { /* fall back to the simple confirm */ }

  if (!confirm(message)) return;

  try {
    const res = await DB.removeClassSubject(subjectsClass, session, term, name);
    if (res && res.error) { alert(res.error); return; }
    await loadClassSubjects(session, term);
    navigate('subjects');
  } catch (e) {
    alert((e && e.message) || 'Failed to remove subject');
  }
}

// ============================================================
// TEACHER MANAGEMENT (Admin only)
// ============================================================
function renderTeachers() {
  const teachers = DB._teachersList || [];
  // Load teachers async and re-render
  if (!DB._teachersLoaded) {
    DB._teachersLoaded = true;
    DB.getTeachers().then(list => {
      DB._teachersList = list || [];
      render();
    });
    return `<div style="padding:40px;text-align:center;color:var(--text-muted);">Loading teachers...</div>`;
  }

  return `
  <div class="page-header">
    <h1 class="page-title">Teachers</h1>
    <button class="btn btn-primary" onclick="showTeacherModal()">+ Add Teacher</button>
  </div>

  <div class="card" style="padding:0;overflow:hidden;">
    ${teachers.length === 0
      ? `<div style="padding:32px;text-align:center;color:var(--text-muted);">No teacher accounts yet. Add one to get started.</div>`
      : `<table class="data-table">
          <thead><tr>
            <th>Name</th><th>Username</th><th>Created</th><th style="width:120px;"></th>
          </tr></thead>
          <tbody>
            ${teachers.map(t => `
            <tr>
              <td style="font-weight:600;">${t.name || t.username}</td>
              <td style="color:var(--text-muted);">${t.username}</td>
              <td style="color:var(--text-muted);font-size:12px;">${t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ''}</td>
              <td>
                <button class="btn btn-ghost btn-sm" onclick="showTeacherModal('${t.id}','${t.username}','${t.name||t.username}')">Edit</button>
                <button class="btn btn-ghost btn-sm" style="color:#dc2626;" onclick="deleteTeacher('${t.id}')">Delete</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>`}
  </div>

  <!-- Teacher Modal -->
  <div id="teacher-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:400px;padding:28px;">
      <h3 id="teacher-modal-title" style="margin-bottom:20px;color:#1a6e3c;">Add Teacher</h3>
      <input type="hidden" id="teacher-id" value="" />
      <div class="form-group" style="margin-bottom:14px;">
        <label>Full Name</label>
        <input id="teacher-name" type="text" class="input" placeholder="e.g. Mrs. Adewale" />
      </div>
      <div class="form-group" style="margin-bottom:14px;">
        <label>Username</label>
        <input id="teacher-username" type="text" class="input" placeholder="e.g. adewale" />
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Password <span id="teacher-pass-hint" style="font-weight:400;color:var(--text-muted);text-transform:none;">(required for new)</span></label>
        <input id="teacher-password" type="password" class="input" placeholder="Leave blank to keep existing" />
      </div>
      <div id="teacher-error" style="color:#dc2626;font-size:13px;margin-bottom:12px;min-height:16px;"></div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" onclick="saveTeacher()">Save</button>
        <button class="btn btn-ghost" onclick="closeTeacherModal()">Cancel</button>
      </div>
    </div>
  </div>`;
}

function showTeacherModal(id='', username='', name='') {
  DB._teachersLoaded = false; // force reload on next render
  document.getElementById('teacher-modal').style.display = 'flex';
  document.getElementById('teacher-modal-title').textContent = id ? 'Edit Teacher' : 'Add Teacher';
  document.getElementById('teacher-id').value = id;
  document.getElementById('teacher-username').value = username;
  document.getElementById('teacher-name').value = name;
  document.getElementById('teacher-password').value = '';
  document.getElementById('teacher-error').textContent = '';
  document.getElementById('teacher-pass-hint').textContent = id ? '(leave blank to keep existing)' : '(required)';
}

function closeTeacherModal() {
  document.getElementById('teacher-modal').style.display = 'none';
}

async function saveTeacher() {
  const id       = document.getElementById('teacher-id').value;
  const username = document.getElementById('teacher-username').value.trim();
  const name     = document.getElementById('teacher-name').value.trim();
  const password = document.getElementById('teacher-password').value;
  const errEl    = document.getElementById('teacher-error');
  errEl.textContent = '';

  if (!username) { errEl.textContent = 'Username is required'; return; }
  if (!id && !password) { errEl.textContent = 'Password is required for new teacher'; return; }

  try {
    if (id) {
      await DB.updateTeacher(id, { username, name, password: password || undefined });
    } else {
      await DB.createTeacher({ username, password, name });
    }
    DB._teachersList = null;
    DB._teachersLoaded = false;
    closeTeacherModal();
    navigate('teachers');
  } catch(e) {
    errEl.textContent = e.message || 'Failed to save teacher';
  }
}

async function deleteTeacher(id) {
  if (!confirm('Delete this teacher account?')) return;
  await DB.deleteTeacher(id);
  DB._teachersList = null;
  DB._teachersLoaded = false;
  navigate('teachers');
}

// ============================================================
// BATCH PRINT — all students in a class
// ============================================================
function batchPrintClass(classId) {
  const settings = DB.getSettings();
  const students = activeStudents().filter(s => s.classId === classId);
  if (students.length === 0) { alert('No students found in ' + classId); return; }

  // Position only assigned when ALL students in the class have results entered
  const studentsWithResults = students.filter(s => !!DB.getResult(s.id, settings.session, settings.term));
  const allHaveResults = studentsWithResults.length === students.length && students.length > 0;
  const withAvg = studentsWithResults.map(s => {
    const r = DB.getResult(s.id, settings.session, settings.term);
    return { id: s.id, avg: computeStudentAvg(s, r) };
  }).sort((a, b) => b.avg - a.avg);

  const rankMap = {};
  withAvg.forEach((s, i) => { rankMap[s.id] = i + 1; });
  const totalRanked = studentsWithResults.length;

  // Build all pages — only students who have results
  const pages = [];
  studentsWithResults.forEach(s => {
    const r = DB.getResult(s.id, settings.session, settings.term);
    const rank = allHaveResults ? rankMap[s.id] : 0;
    if (isCrecheClass(classId)) {
      pages.push(buildCrecheResultHTML(s, r, rank, totalRanked));
    } else {
      pages.push(buildResultHTML(s, r, rank, totalRanked, true));
    }
  });

  if (pages.length === 0) { alert('No results entered for ' + classId + ' yet.'); return; }

  const combined = pages.join('<div style="page-break-after:always;"></div>');
  const win = window.open('', '_blank');
  win.document.write(combined);
  win.document.close();
  win.document.title = classId + ' - Results';
  setTimeout(() => win.print(), 700);
}

// ============================================================
// BATCH PRINT PAGE
// ============================================================
function renderBatchPrint() {
  const settings = DB.getSettings();
  const students = activeStudents();

  // Count results per class
  const classData = ALL_CLASSES.map(cls => {
    const clsStudents = students.filter(s => s.classId === cls);
    const withResult  = clsStudents.filter(s => DB.getResult(s.id, settings.session, settings.term));
    return { cls, total: clsStudents.length, withResult: withResult.length };
  }).filter(d => d.total > 0);

  return `
  <div class="page-header">
    <h1 class="page-title">Batch Print</h1>
    <div class="page-meta">${settings.session} &nbsp;·&nbsp; ${settings.term}</div>
  </div>

  <div class="card" style="margin-bottom:20px;padding:16px 20px;background:linear-gradient(135deg,#f0fdf4,#e8f5e9);border-left:4px solid #55A845;">
    <div style="font-weight:700;color:#1a6e3c;margin-bottom:4px;">How Batch Print Works</div>
    <div style="font-size:13px;color:#2d6a4f;">Select a class and click Print — every student's result sheet prints on a separate page, with correct class rankings auto-calculated. Only students with entered results are included.</div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;">
    <table class="data-table">
      <thead>
        <tr>
          <th>Class</th>
          <th>Total Students</th>
          <th>Results Ready</th>
          <th>Coverage</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        ${classData.length === 0
          ? `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--text-muted);">No students added yet. Go to Students to add them.</td></tr>`
          : classData.map(d => {
              const pct = d.total > 0 ? Math.round(d.withResult / d.total * 100) : 0;
              const barColor = pct === 100 ? '#55A845' : pct > 50 ? '#d97706' : '#dc2626';
              return `<tr>
                <td style="font-weight:700;color:#1a6e3c;">${d.cls}</td>
                <td style="text-align:center;">${d.total}</td>
                <td style="text-align:center;font-weight:600;">${d.withResult}</td>
                <td style="min-width:140px;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <div style="flex:1;height:6px;background:#e5e7eb;border-radius:99px;overflow:hidden;">
                      <div style="height:100%;width:${pct}%;background:${barColor};border-radius:99px;transition:width 0.3s;"></div>
                    </div>
                    <span style="font-size:12px;font-weight:600;color:${barColor};min-width:32px;">${pct}%</span>
                  </div>
                </td>
                <td>
                  <div style="display:flex;gap:8px;">
                    ${d.withResult > 0
                      ? `<button class="btn btn-primary btn-sm" onclick="batchPrintClass('${d.cls}')">
                          🖨️ Print All ${d.withResult} Result${d.withResult !== 1 ? 's' : ''}
                        </button>`
                      : `<span style="font-size:12px;color:var(--text-muted);">No results yet</span>`}
                    <button class="btn btn-secondary btn-sm" onclick="downloadClassList('${d.cls}')">
                      📥 Student List
                    </button>
                  </div>
                </td>
              </tr>`;
            }).join('')}
      </tbody>
    </table>
  </div>

  <div style="margin-top:20px;" class="card">
    <div style="font-weight:600;margin-bottom:12px;color:var(--text-primary);">Print All Classes at Once</div>
    <div style="font-size:13px;color:var(--text-muted);margin-bottom:16px;">
      Prints every result sheet across all classes in one go. Make sure all results are entered first.
    </div>
    <button class="btn btn-primary" onclick="printAllClasses()">
      🖨️ Print Entire School (${classData.reduce((a,d)=>a+d.withResult,0)} results)
    </button>
  </div>

  <div style="margin-top:20px;" class="card">
    <div style="font-weight:600;margin-bottom:12px;color:var(--text-primary);">📑 Result Ledger (Record Keeping)</div>
    <div style="font-size:13px;color:var(--text-muted);margin-bottom:16px;">
      Generates one compact broadsheet per class — every student, every subject score, total, average and position — for a chosen session and term. Print it or save as PDF to keep as the school's permanent result ledger.
    </div>
    <button class="btn btn-secondary" onclick="showLedgerModal()">📑 Download Result Ledger</button>
  </div>

  <!-- Result Ledger Modal -->
  <div id="ledger-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:420px;padding:28px;">
      <h3 style="margin-bottom:16px;color:#1a6e3c;">📑 Download Result Ledger</h3>
      <div class="form-group" style="margin-bottom:14px;">
        <label>Session</label>
        <input id="ledger-session" type="text" class="input" value="${settings.session}" />
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Term</label>
        <select id="ledger-term" class="input">
          ${TERMS.map(t=>`<option value="${t}" ${settings.term===t?'selected':''}>${t}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" id="ledger-go-btn" onclick="downloadResultLedger()">📑 Generate</button>
        <button class="btn btn-ghost" onclick="document.getElementById('ledger-modal').style.display='none'">Cancel</button>
      </div>
    </div>
  </div>`;
}

function showLedgerModal() {
  document.getElementById('ledger-modal').style.display = 'flex';
}

// ── RESULT LEDGER (broadsheet, all classes, for one session/term) ──────
async function downloadResultLedger() {
  const session = document.getElementById('ledger-session')?.value.trim();
  const term    = document.getElementById('ledger-term')?.value;
  if (!session || !term) { alert('Please enter a session and term.'); return; }

  const btn = document.getElementById('ledger-go-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Generating…'; }
  try {
    // Subjects are scoped per (session, term) — load the right list for the
    // term being archived, then restore whatever the app was showing before.
    const restoreSession = window._entrySession, restoreTerm = window._entryTerm;
    await loadClassSubjects(session, term);
    const html = buildLedgerHTML(session, term);
    await loadClassSubjects(restoreSession || undefined, restoreTerm || undefined);

    document.getElementById('ledger-modal').style.display = 'none';
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    win.document.title = `Result Ledger — ${session} ${term} — Criterion Amazing College`;
  } catch (e) {
    alert('Could not generate the ledger: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '📑 Generate'; }
  }
}

function buildLedgerHTML(session, term) {
  const students = DB.getStudents();
  const logoSrc  = (typeof SCHOOL_LOGO !== 'undefined' && SCHOOL_LOGO) ? SCHOOL_LOGO : null;
  const logoTag  = logoSrc
    ? `<img src="${logoSrc}" style="width:60px;height:60px;object-fit:contain;border-radius:50%;border:2px solid #1a6e3c;" />`
    : `<div style="width:60px;height:60px;background:linear-gradient(135deg,#1a6e3c,#55A845);border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:20px;">CC</div>`;

  const sections = ALL_CLASSES.map(cls => {
    const clsStudents = students.filter(s => s.classId === cls);
    if (clsStudents.length === 0) return '';

    const creche = isCrecheClass(cls);
    const subjects = creche
      ? getCrecheSections(cls).sections.flatMap(sec => sec.skills)
      : (CLASS_SUBJECTS[cls] || []);

    // Compute each student's row + average, so we can rank the class.
    const withData = clsStudents.map(s => {
      const r = DB.getResult(s.id, session, term);
      const scores = r ? r.scores || {} : {};
      const { rows, avg, totalScore, count } = creche
        ? computeCrecheResult(scores, subjects)
        : computeResult(scores, subjects);
      return { student: s, hasResult: !!r, rows, avg: parseFloat(avg) || 0, totalScore, count };
    });

    const withResults  = withData.filter(d => d.hasResult);
    const allHave       = withResults.length === withData.length && withData.length > 0;
    const ranked         = [...withResults].sort((a, b) => b.avg - a.avg);
    const rankOf = {};
    ranked.forEach((d, i) => { rankOf[d.student.id] = i + 1; });

    const sorted = [...withData].sort((a, b) => a.student.name.localeCompare(b.student.name));

    const rowsHTML = sorted.map((d, i) => {
      const cells = subjects.map(sub => {
        const cell = d.rows.find(r => r.sub === sub);
        return `<td style="text-align:center;padding:4px 3px;">${cell && cell.has ? cell.total : (d.hasResult ? '-' : '')}</td>`;
      }).join('');
      const status = studentStatusBadgePlain(d.student.status);
      return `
        <tr style="background:${i%2===0?'#fff':'#f7fdf8'};">
          <td style="padding:4px 6px;text-align:center;">${i+1}</td>
          <td style="padding:4px 8px;font-weight:600;white-space:nowrap;">${d.student.name}</td>
          ${cells}
          <td style="padding:4px 6px;text-align:center;font-weight:700;">${d.hasResult ? d.totalScore : ''}</td>
          <td style="padding:4px 6px;text-align:center;font-weight:700;">${d.hasResult ? d.avg.toFixed(2) : ''}</td>
          <td style="padding:4px 6px;text-align:center;">${allHave && d.hasResult ? getOrdinal(rankOf[d.student.id]) : '-'}</td>
          <td style="padding:4px 6px;text-align:center;font-size:10px;">${status}</td>
        </tr>`;
    }).join('');

    return `
    <div class="ledger-section">
      <div class="ledger-class-header">
        <div>
          <div class="ledger-class-name">${cls}</div>
          <div class="ledger-class-meta">${session} &nbsp;·&nbsp; ${term} &nbsp;·&nbsp; ${clsStudents.length} student${clsStudents.length!==1?'s':''} &nbsp;·&nbsp; ${withResults.length} result${withResults.length!==1?'s':''} recorded</div>
        </div>
      </div>
      <table class="ledger-table">
        <thead>
          <tr>
            <th style="width:26px;">#</th>
            <th style="text-align:left;min-width:150px;">Student Name</th>
            ${subjects.map(sub=>`<th>${escapeHtml(sub)}</th>`).join('')}
            <th>Total</th>
            <th>Avg</th>
            <th>Pos</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${rowsHTML}</tbody>
      </table>
    </div>`;
  }).filter(Boolean).join('<div style="page-break-after:always;"></div>');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<title>Result Ledger — ${session} ${term}</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color:#111; margin:0; padding:0; }
  .doc-header { display:flex; align-items:center; gap:16px; border-bottom:3px solid #1a6e3c; padding-bottom:12px; margin-bottom:16px; }
  .doc-header .school-name { font-size:18px; font-weight:900; color:#1a6e3c; text-transform:uppercase; letter-spacing:0.5px; }
  .doc-header .doc-sub { font-size:12px; color:#555; margin-top:2px; }
  .ledger-class-header { display:flex; justify-content:space-between; align-items:baseline; background:linear-gradient(135deg,#1a6e3c,#55A845); color:#fff; padding:8px 14px; border-radius:6px; margin-bottom:8px; }
  .ledger-class-name { font-size:14px; font-weight:800; }
  .ledger-class-meta { font-size:11px; opacity:0.9; }
  .ledger-table { width:100%; border-collapse:collapse; font-size:10.5px; margin-bottom:26px; }
  .ledger-table th { background:#e8f5e9; color:#1a6e3c; padding:5px 3px; font-size:9.5px; text-transform:uppercase; border:1px solid #d5e8d5; text-align:center; }
  .ledger-table td { border:1px solid #e5e7eb; }
  .ledger-section { margin-bottom:10px; }
  .no-print { }
  @media print { .no-print { display:none !important; } }
</style>
</head>
<body>
  <div style="padding:0 4mm;">
    <div class="no-print" style="margin-bottom:14px;display:flex;gap:10px;">
      <button onclick="window.print()" style="padding:8px 18px;background:#1a6e3c;color:white;border:none;border-radius:6px;font-size:13px;font-weight:600;cursor:pointer;">🖨️ Print / Save as PDF</button>
      <button onclick="window.close()" style="padding:8px 14px;background:#f3f4f6;color:#555;border:1px solid #ddd;border-radius:6px;font-size:13px;cursor:pointer;">Close</button>
    </div>
    <div class="doc-header">
      ${logoTag}
      <div>
        <div class="school-name">Criterion Amazing College — Result Ledger</div>
        <div class="doc-sub">Osogbo, Osun State &nbsp;·&nbsp; Session: ${session} &nbsp;·&nbsp; Term: ${term} &nbsp;·&nbsp; Generated: ${new Date().toLocaleDateString('en-NG',{day:'2-digit',month:'long',year:'numeric'})}</div>
      </div>
    </div>
    ${sections || '<p style="padding:40px;text-align:center;color:#888;">No students found.</p>'}
  </div>
</body>
</html>`;
}

function studentStatusBadgePlain(status) {
  if (status === 'repeat') return 'Repeat';
  if (status === 'graduated') return 'Graduated';
  return 'Active';
}

function printAllClasses() {
  const settings = DB.getSettings();
  const students  = activeStudents();
  const pages = [];

  ALL_CLASSES.forEach(cls => {
    const clsStudents = students.filter(s => s.classId === cls);
    if (clsStudents.length === 0) return;

    const clsWithResults = clsStudents.filter(s => !!DB.getResult(s.id, settings.session, settings.term));
    const allHaveResults = clsWithResults.length === clsStudents.length && clsStudents.length > 0;
    const withAvg = clsWithResults.map(s => {
      const r = DB.getResult(s.id, settings.session, settings.term);
      return { id: s.id, avg: computeStudentAvg(s, r) };
    }).sort((a, b) => b.avg - a.avg);

    const rankMap = {};
    withAvg.forEach((s, i) => { rankMap[s.id] = i + 1; });
    const totalRanked = clsWithResults.length;

    clsWithResults.forEach(s => {
      const r = DB.getResult(s.id, settings.session, settings.term);
      const rank = allHaveResults ? rankMap[s.id] : 0;
      if (isCrecheClass(cls)) {
        pages.push(buildCrecheResultHTML(s, r, rank, totalRanked));
      } else {
        pages.push(buildResultHTML(s, r, rank, totalRanked, true));
      }
    });
  });

  if (pages.length === 0) { alert('No results found across any class.'); return; }
  const combined = pages.join('<div style="page-break-after:always;"></div>');
  const win = window.open('', '_blank');
  win.document.write(combined);
  win.document.close();
  const settings2 = DB.getSettings();
  win.document.title = 'Criterion Amazing College - All Results - ' + settings2.session + ' ' + settings2.term;
  setTimeout(() => win.print(), 700);
}

// ============================================================
// CRECHE ENTRY FORM
// ============================================================
function renderCrecheEntryForm(student, existing, entrySession, entryTerm) {
  const classDef = getCrecheSections(student.classId);
  const ratings  = existing.scores || {};
  const allSubjects = classDef.sections.flatMap(s => s.skills);
  const { rows: computedRows, totalScore, count, avg } = computeCrecheResult(ratings, allSubjects);
  const rowMap = {};
  computedRows.forEach(r => { rowMap[r.sub] = r; });

  const sectionRows = classDef.sections.map(section => {
    const headerRow = `
      <tr>
        <td colspan="5" style="background:${section.color};color:#fff;font-weight:700;font-size:13px;padding:8px 12px;text-align:left;">
          ${section.title}
        </td>
      </tr>`;

    const skillRows = section.skills.map((skill, i) => {
      const rowBg = i % 2 === 0 ? '#ffffff' : '#f5f5f5';
      const row   = rowMap[skill] || {};
      const grade = row.has ? { rating: row.rating, color: row.color } : null;
      return `<tr style="background:${rowBg};" data-creche-row="${skill}">
        <td style="text-align:left;padding:7px 12px;font-weight:500;font-size:13px;width:32%;color:#111;">${skill}</td>
        <td style="padding:5px 8px;width:13%;">
          <input type="number" class="score-inp creche-ca" min="0" max="40"
            data-sub="${skill}" data-type="ca"
            value="${row.ca !== undefined ? row.ca : ''}" placeholder="0-40"
            style="width:64px;text-align:center;padding:4px 6px;border:1.5px solid #aaa;border-radius:6px;background:#fff;color:#111;font-size:14px;"
            oninput="updateCrecheRow(this)" />
        </td>
        <td style="padding:5px 8px;width:13%;">
          <input type="number" class="score-inp creche-exam" min="0" max="60"
            data-sub="${skill}" data-type="exam"
            value="${row.exam !== undefined ? row.exam : ''}" placeholder="0-60"
            style="width:64px;text-align:center;padding:4px 6px;border:1.5px solid #aaa;border-radius:6px;background:#fff;color:#111;font-size:14px;"
            oninput="updateCrecheRow(this)" />
        </td>
        <td class="creche-total-cell" data-sub="${skill}" style="padding:7px 12px;font-weight:700;font-size:13px;color:#111;">
          ${row.total !== undefined ? row.total : ''}
        </td>
        <td class="creche-grade-cell" data-sub="${skill}" style="padding:7px 12px;font-weight:bold;font-size:13px;color:${grade?grade.color:'#888'};">
          ${grade ? grade.rating : '—'}
        </td>
      </tr>`;
    }).join('');

    return headerRow + skillRows;
  }).join('');

  return `
  <div class="page-header">
    <h1 class="page-title">Enter Result <span style="font-size:14px;font-weight:500;color:var(--text-muted);">(Creche)</span></h1>
    <button class="btn btn-ghost" onclick="window._entrySession=null;window._entryTerm=null;navigate('results')">← Back</button>
  </div>

  <div class="result-entry-header card" style="margin-bottom:16px;">
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
      ${student.passport
        ? `<img src="${student.passport}" style="width:56px;height:64px;object-fit:cover;border-radius:6px;border:2px solid #00B050;" />`
        : `<div style="width:56px;height:64px;background:#e8f5e9;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:28px;">👤</div>`}
      <div style="flex:1;min-width:200px;">
        <div style="font-size:18px;font-weight:700;margin-bottom:${student.admissionNo ? '2px' : '8px'};">${student.name} &nbsp;<span style="font-size:13px;font-weight:500;color:var(--text-muted);">${student.classId}</span></div>
        ${student.admissionNo ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Adm. No: <strong>${escapeHtml(student.admissionNo)}</strong></div>` : ''}
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <div class="form-group">
            <label>Session</label>
            <input id="entry-session" type="text" class="input" style="width:120px;"
              value="${entrySession}"
              onchange="window._entrySession=this.value;reloadEntryResult();" />
          </div>
          <div class="form-group">
            <label>Term</label>
            <select id="entry-term" class="input" style="width:130px;"
              onchange="window._entryTerm=this.value;reloadEntryResult();">
              ${TERMS.map(t=>`<option value="${t}" ${entryTerm===t?'selected':''}>${t}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px;">
    <div style="padding:12px 16px;background:#00B050;color:white;font-weight:600;font-size:13px;display:flex;justify-content:space-between;align-items:center;">
      <span>Skills &amp; Character Ratings — ${student.classId}</span>
      <span id="creche-entry-progress" style="font-size:12px;">${count}/${allSubjects.length} entered</span>
    </div>
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#e8f5e9;">
            <th style="text-align:left;padding:8px 12px;font-size:12px;color:#1a6e3c;text-transform:uppercase;letter-spacing:0.5px;width:32%;">Skill / Area</th>
            <th style="padding:8px 12px;font-size:12px;color:#1a6e3c;text-transform:uppercase;letter-spacing:0.5px;width:13%;">CA /40</th>
            <th style="padding:8px 12px;font-size:12px;color:#1a6e3c;text-transform:uppercase;letter-spacing:0.5px;width:13%;">Exam /60</th>
            <th style="padding:8px 12px;font-size:12px;color:#1a6e3c;text-transform:uppercase;letter-spacing:0.5px;width:14%;">Total</th>
            <th style="padding:8px 12px;font-size:12px;color:#1a6e3c;text-transform:uppercase;letter-spacing:0.5px;width:28%;">Rating</th>
          </tr>
        </thead>
        <tbody>${sectionRows}</tbody>
        <tfoot>
          <tr style="background:#00623a;color:white;font-weight:bold;">
            <td style="padding:6px 10px;" colspan="3">Total</td>
            <td id="creche-foot-total" style="text-align:center;">${totalScore||''}</td>
            <td id="creche-foot-avg" style="text-align:center;">Avg: ${avg}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>

  <div class="card" style="margin-bottom:16px;">
    <div class="form-group">
      <label>${schoolOfClass(student.classId).headTitle}'s Comment <span style="font-weight:400;color:var(--text-muted);text-transform:none;">(leave blank for auto-generated)</span></label>
      <input id="r-principal" type="text" class="input" value="${existing.principalComment||''}"
        placeholder="Auto-generated based on ratings — or type to override" />
    </div>
    <div class="form-group" style="margin-top:12px;">
      <label>Days Attended</label>
      <input id="r-days" type="number" class="input" style="width:140px;" value="${student.daysAttended||''}" placeholder="e.g. 60" />
    </div>
  </div>

  <div style="display:flex;gap:12px;">
    <button class="btn btn-primary" onclick="saveCrecheResult()">💾 Save Result</button>
    <button class="btn btn-secondary" onclick="saveCrecheAndPreview()">👁 Save &amp; Preview</button>
    <button class="btn btn-ghost" onclick="window._entrySession=null;window._entryTerm=null;navigate('results')">Cancel</button>
  </div>`;
}

function updateCrecheRow(input) {
  const sub  = input.dataset.sub;
  const row  = document.querySelector(`tr[data-creche-row="${sub}"]`);
  if (!row) return;
  const caEl    = row.querySelector('.creche-ca');
  const examEl  = row.querySelector('.creche-exam');
  const totalEl = row.querySelector('.creche-total-cell');
  const gradeEl = row.querySelector('.creche-grade-cell');
  if (!caEl || !examEl || !totalEl || !gradeEl) return;
  const ca   = parseFloat(caEl.value)   || 0;
  const exam = parseFloat(examEl.value) || 0;
  const has  = caEl.value !== '' && examEl.value !== '';
  if (has) {
    const { rating, color } = getCrecheGrade(ca + exam);
    totalEl.textContent = ca + exam;
    gradeEl.textContent = rating;
    gradeEl.style.color = color;
  } else {
    totalEl.textContent = '';
    gradeEl.textContent = '—';
    gradeEl.style.color = '#aaa';
  }

  // Recompute the footer totals across every skill row currently on screen.
  let totalScore = 0, count = 0, entered = 0;
  document.querySelectorAll('[data-creche-row]').forEach(r => {
    const c = r.querySelector('.creche-ca')?.value;
    const e = r.querySelector('.creche-exam')?.value;
    entered++;
    if (c !== '' && c !== undefined && e !== '' && e !== undefined) {
      totalScore += (parseFloat(c)||0) + (parseFloat(e)||0);
      count++;
    }
  });
  const avg = count > 0 ? (totalScore/count).toFixed(2) : '0.00';
  const footTotal = document.getElementById('creche-foot-total');
  const footAvg   = document.getElementById('creche-foot-avg');
  const progress  = document.getElementById('creche-entry-progress');
  if (footTotal) footTotal.textContent = totalScore || '';
  if (footAvg)   footAvg.textContent   = 'Avg: ' + avg;
  if (progress)  progress.textContent  = count + '/' + entered + ' entered';
}

async function saveCrecheResult(andPreview=false) {
  const settings = DB.getSettings();
  const student  = DB.getStudent(editStudentId);
  if (!student) return;

  const saveSession = document.getElementById('entry-session')?.value || settings.session;
  const saveTerm    = document.getElementById('entry-term')?.value    || settings.term;

  // Collect CA+Exam scores
  const scores = {};
  document.querySelectorAll('.score-inp').forEach(inp => {
    const sub  = inp.dataset.sub;
    const type = inp.dataset.type;
    if (!sub || !type) return;
    if (!scores[sub]) scores[sub] = {};
    scores[sub][type] = inp.value;
  });

  // Update days attended on student
  const days = document.getElementById('r-days')?.value;
  const students = DB.getStudents();
  const si = students.findIndex(s=>s.id===editStudentId);
  if (si>=0) students[si].daysAttended = days;
  await DB.saveStudent({ ...students[si], daysAttended: days });

  await DB.saveResult({
    studentId:        student.id,
    session:          saveSession,
    term:             saveTerm,
    scores,
    teacherComment:   '',
    principalComment: document.getElementById('r-principal')?.value || '',
    isCreche:         true,
  });

  window._entrySession = null;
  window._entryTerm    = null;

  if (andPreview) { previewStudentId = editStudentId; previewReturnPage='results'; navigate('preview_result'); }
  else { navigate('results'); }
}

function saveCrecheAndPreview() { saveCrecheResult(true); }

// ============================================================
// BURSARS MANAGEMENT (Admin only)
// ============================================================
function renderBursars() {
  const bursars = DB._bursarsList || [];
  if (!DB._bursarsLoaded) {
    DB._bursarsLoaded = true;
    DB.getBursars().then(list => {
      DB._bursarsList = list || [];
      render();
    });
    return `<div style="padding:40px;text-align:center;color:var(--text-muted);">Loading bursars...</div>`;
  }

  return `
  <div class="page-header">
    <h1 class="page-title">Bursars</h1>
    <button class="btn btn-primary" onclick="showBursarModal()">+ Add Bursar</button>
  </div>

  <div class="card" style="margin-bottom:16px;padding:14px 18px;background:linear-gradient(135deg,#f0fdf4,#e8f5e9);border-left:4px solid #1a6e3c;">
    <div style="font-weight:700;color:#1a6e3c;margin-bottom:4px;">About Bursar Accounts</div>
    <div style="font-size:13px;color:#2d6a4f;">Bursars can log in, create receipts, view all receipts, and share receipt links. They cannot access student data, results, or settings.</div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;">
    ${bursars.length === 0
      ? `<div style="padding:32px;text-align:center;color:var(--text-muted);">No bursar accounts yet. Add one to get started.</div>`
      : `<table class="data-table">
          <thead><tr>
            <th>Name</th><th>Username</th><th>Created</th><th style="width:140px;"></th>
          </tr></thead>
          <tbody>
            ${bursars.map(b => `
            <tr>
              <td style="font-weight:600;">${b.name || b.username}</td>
              <td style="color:var(--text-muted);">${b.username}</td>
              <td style="color:var(--text-muted);font-size:12px;">${b.createdAt ? new Date(b.createdAt).toLocaleDateString() : ''}</td>
              <td>
                <button class="btn btn-ghost btn-sm" onclick="showBursarModal('${b.id}','${b.username}','${(b.name||b.username).replace(/'/g,"\\'")}')">Edit</button>
                <button class="btn btn-ghost btn-sm" style="color:#dc2626;" onclick="deleteBursar('${b.id}')">Delete</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>`}
  </div>

  <!-- Bursar Modal -->
  <div id="bursar-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:1000;align-items:center;justify-content:center;">
    <div class="card" style="width:400px;padding:28px;">
      <h3 id="bursar-modal-title" style="margin-bottom:20px;color:#1a6e3c;">Add Bursar</h3>
      <input type="hidden" id="bursar-id" value="" />
      <div class="form-group" style="margin-bottom:14px;">
        <label>Full Name</label>
        <input id="bursar-name" type="text" class="input" placeholder="e.g. Mrs. Adeyemi" />
      </div>
      <div class="form-group" style="margin-bottom:14px;">
        <label>Username</label>
        <input id="bursar-username" type="text" class="input" placeholder="e.g. bursar" />
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label>Password <span id="bursar-pass-hint" style="font-weight:400;color:var(--text-muted);text-transform:none;">(required for new)</span></label>
        <input id="bursar-password" type="password" class="input" placeholder="Leave blank to keep existing" />
      </div>
      <div id="bursar-error" style="color:#dc2626;font-size:13px;margin-bottom:12px;min-height:16px;"></div>
      <div style="display:flex;gap:10px;">
        <button class="btn btn-primary" onclick="saveBursar()">Save</button>
        <button class="btn btn-ghost" onclick="closeBursarModal()">Cancel</button>
      </div>
    </div>
  </div>`;
}

function showBursarModal(id='', username='', name='') {
  DB._bursarsLoaded = false;
  document.getElementById('bursar-modal').style.display = 'flex';
  document.getElementById('bursar-modal-title').textContent = id ? 'Edit Bursar' : 'Add Bursar';
  document.getElementById('bursar-id').value       = id;
  document.getElementById('bursar-username').value = username;
  document.getElementById('bursar-name').value     = name;
  document.getElementById('bursar-password').value = '';
  document.getElementById('bursar-error').textContent = '';
  document.getElementById('bursar-pass-hint').textContent = id ? '(leave blank to keep existing)' : '(required)';
}

function closeBursarModal() {
  document.getElementById('bursar-modal').style.display = 'none';
}

async function saveBursar() {
  const id       = document.getElementById('bursar-id').value;
  const username = document.getElementById('bursar-username').value.trim();
  const name     = document.getElementById('bursar-name').value.trim();
  const password = document.getElementById('bursar-password').value;
  const errEl    = document.getElementById('bursar-error');
  errEl.textContent = '';

  if (!username) { errEl.textContent = 'Username is required'; return; }
  if (!id && !password) { errEl.textContent = 'Password is required for new bursar'; return; }

  try {
    if (id) {
      await DB.updateBursar(id, { username, name, password: password || undefined });
    } else {
      await DB.createBursar({ username, password, name });
    }
    DB._bursarsList  = null;
    DB._bursarsLoaded = false;
    closeBursarModal();
    navigate('bursars');
  } catch(e) {
    errEl.textContent = e.message || 'Failed to save bursar';
  }
}

async function deleteBursar(id) {
  if (!confirm('Delete this bursar account?')) return;
  await DB.deleteBursar(id);
  DB._bursarsList  = null;
  DB._bursarsLoaded = false;
  navigate('bursars');
}

