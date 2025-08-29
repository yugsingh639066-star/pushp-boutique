// script.js (frontend logic calling backend APIs)

const api = {
  gallery: '/api/gallery',
  uploadGallery: '/api/gallery/upload',
  bookings: '/api/bookings',
  bookingsByName: name => `/api/bookings/customer/${encodeURIComponent(name)}`,
  updateBooking: id => `/api/bookings/${id}/update`,
  messages: id => `/api/bookings/${id}/messages`,
  postMessage: id => `/api/bookings/${id}/message`,
  notifiedSeen: id => `/api/bookings/${id}/notifiedSeen`,
  ownerLogin: '/api/owner/login',
  changeOwner: '/api/owner/change'
};

let currentUser = null;
let ownerLogged = false;

// Navigation
document.querySelectorAll('.nav-btn').forEach(b=>{
  b.addEventListener('click', ()=> {
    const t = b.dataset.target;
    document.querySelectorAll('main .card, main section').forEach(s=> s.style.display = 'none');
    document.getElementById(t).style.display = 'block';
    if(t === 'gallery') loadGallery();
    if(t === 'my') loadMyBookings();
    if(t === 'owner' && ownerLogged) loadAllBookings();
  });
});
document.getElementById('home').style.display = 'block';

// Gallery load
async function loadGallery(){
  const grid = document.getElementById('galleryGrid');
  grid.innerHTML = 'Loading...';
  const res = await fetch(api.gallery);
  const items = await res.json();
  grid.innerHTML = '';
  if(items.length === 0) grid.innerHTML = '<div class="small">No images yet</div>';
  items.forEach(it => {
    const div = document.createElement('div');
    div.className = 'gcard';
    div.innerHTML = `<img src="${it.src}" alt=""><div style="padding:8px"><button class="btn-like">❤️ Like</button></div>`;
    grid.appendChild(div);
    div.querySelector('img').addEventListener('click', ()=> openModal(it.src));
    div.querySelector('.btn-like').addEventListener('click', async ()=> {
      await fetch('/api/gallery/like', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ src: it.src })});
      alert('Liked (demo)');
    });
  });
}

// modal
function openModal(src){ document.getElementById('imgModalImg').src = src; document.getElementById('imgModal').style.display = 'flex'; document.body.style.overflow='hidden';}
function closeModal(e){ if(e && e.target.tagName === 'IMG') return; document.getElementById('imgModal').style.display = 'none'; document.getElementById('imgModalImg').src = ''; document.body.style.overflow=''; }

// Owner gallery upload
document.getElementById('uploadGalleryBtn')?.addEventListener('click', async ()=>{
  const f = document.getElementById('ownerGalleryFile').files[0];
  if(!f) return alert('Select file');
  const fd = new FormData(); fd.append('image', f);
  const res = await fetch(api.uploadGallery, { method:'POST', body: fd });
  const j = await res.json();
  if(j.ok){ alert('Uploaded'); loadGallery(); document.getElementById('ownerGalleryFile').value=''; } else alert('Upload failed');
});

// Booking: login (name-only)
document.getElementById('loginBtn').addEventListener('click', ()=>{
  const name = document.getElementById('custName').value.trim();
  if(!name) return alert('Enter name');
  currentUser = name;
  document.getElementById('whoName').textContent = name;
  document.getElementById('loginRow').style.display = 'none';
  document.getElementById('bookingForm').style.display = 'block';
  document.querySelector('[data-target="my"]').click();
});

// create booking
document.getElementById('bookForm').addEventListener('submit', async e=>{
  e.preventDefault();
  if(!currentUser) return alert('Login first by entering your name.');
  const form = e.target;
  const fd = new FormData(form);
  fd.append('name', currentUser);
  const res = await fetch(api.bookings, { method:'POST', body: fd });
  const j = await res.json();
  if(j.ok){ alert('Booking created: ' + j.id); form.reset(); document.querySelector('[data-target="my"]').click(); }
  else alert('Failed: ' + (j.error || ''));
});

// load my bookings
async function loadMyBookings(){
  if(!currentUser){ document.getElementById('myBookings').innerHTML = '<div class="small">Enter your name in Book Stitching first.</div>'; return; }
  const res = await fetch(api.bookingsByName(currentUser));
  const list = await res.json();
  const host = document.getElementById('myBookings'); host.innerHTML = '';
  for(const b of list){
    const el = document.createElement('div'); el.className = 'card';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between">
        <div><strong>${b.type}</strong> • ${new Date(b.date).toDateString()}</div>
        <div class="small">Status: <strong>${b.status}</strong></div>
      </div>
      <div class="small">Booking ID: ${b.id}</div>
      <div class="small">Owner Reply: ${b.ownerReply || 'No reply yet'}</div>
      ${b.completionDate ? `<div class="small">Completion: ${new Date(b.completionDate).toDateString()}</div>` : ''}
      ${b.design ? `<img src="${b.design}" style="width:120px;cursor:pointer" onclick="openModal('${b.design}')">` : ''}
      <div style="margin-top:8px"><input id="msg-${b.id}" placeholder="Message owner"><button onclick="postMessage('${b.id}','customer')">Send</button></div>
      <div id="msgs-${b.id}" class="small"></div>
    `;
    host.appendChild(el);
    loadMessages(b.id);
    if(b.notified){
      await fetch(`/api/bookings/${encodeURIComponent(b.id)}/notifiedSeen`, { method:'POST' });
      alert('Your booking ' + b.id + ' has an update from owner.');
    }
  }
}

// polling every 9s for my bookings when viewing
setInterval(()=>{ if(currentUser && document.getElementById('my').style.display !== 'none') loadMyBookings(); }, 9000);

// messages
async function postMessage(bookingId, sender){
  const inp = document.getElementById('msg-' + bookingId);
  const text = inp ? inp.value.trim() : '';
  if(!text) return;
  await fetch(api.postMessage(bookingId), { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ sender, text })});
  if(sender === 'customer') { inp.value=''; loadMessages(bookingId); }
}
async function loadMessages(bookingId){
  const res = await fetch(api.messages(bookingId));
  const msgs = await res.json();
  document.getElementById('msgs-' + bookingId).innerHTML = msgs.map(m=>`<div><strong>${m.sender}:</strong> ${m.text}</div>`).join('');
}

// Owner login
document.getElementById('ownerLoginBtn').addEventListener('click', async ()=>{
  const pwd = document.getElementById('ownerPassword').value.trim();
  if(!pwd) return alert('Enter password');
  const res = await fetch(api.ownerLogin, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ password: pwd })});
  if(res.ok){ ownerLogged = true; document.getElementById('ownerArea').style.display='block'; document.getElementById('ownerLogin').style.display='none'; loadAllBookings(); loadGallery(); }
  else { const j = await res.json(); alert('Login failed: ' + (j.error||'')); }
});

// change owner password
document.getElementById('changePwdBtn')?.addEventListener('click', async ()=>{
  const np = document.getElementById('newOwnerPwd').value.trim();
  if(!np) return alert('Enter new password');
  const res = await fetch(api.changeOwner, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ newPwd: np })});
  const j = await res.json();
  if(j.ok) alert('Password changed'); else alert('Failed');
});

// load all bookings (owner view)
async function loadAllBookings(){
  const res = await fetch(api.bookings);
  const list = await res.json();
  const host = document.getElementById('allBookings'); host.innerHTML = '';
  for(const b of list){
    const el = document.createElement('div'); el.className = 'card';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between">
        <div><strong>${b.name}</strong> • ${new Date(b.date).toDateString()}</div>
        <div class="small">ID: ${b.id}</div>
      </div>
      <div class="small">Contact: ${b.contact}</div>
      <div class="small">Type: ${b.type}</div>
      ${b.design?`<img src="${b.design}" style="width:120px;cursor:pointer" onclick="openModal('${b.design}')">`:''}
      <div style="margin-top:8px">
        <select id="st-${b.id}">
          <option ${b.status==='Pending'?'selected':''}>Pending</option>
          <option ${b.status==='Accepted'?'selected':''}>Accepted</option>
          <option ${b.status==='In Progress'?'selected':''}>In Progress</option>
          <option ${b.status==='Completed'?'selected':''}>Completed</option>
        </select>
        <input id="cd-${b.id}" type="date" value="${b.completionDate? new Date(b.completionDate).toISOString().slice(0,10):''}">
        <input id="rp-${b.id}" placeholder="Reply" value="${b.ownerReply||''}">
        <button onclick="ownerSave('${b.id}')">Save</button>
        <button onclick="ownerChat('${b.id}')">Chat</button>
      </div>
      <div id="ownerMsgs-${b.id}" class="small"></div>
    `;
    host.appendChild(el);
    loadMessages(b.id);
  }
}
async function ownerSave(id){
  const status = document.getElementById('st-'+id).value;
  const cd = document.getElementById('cd-'+id).value;
  const rp = document.getElementById('rp-'+id).value;
  await fetch('/api/bookings/' + encodeURIComponent(id) + '/update', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ status, ownerReply: rp, completionDate: cd })});
  alert('Saved. Customer will be notified on next check.');
  loadAllBookings();
}
function ownerChat(id){
  const txt = prompt('Message to customer:');
  if(!txt) return;
  fetch(api.postMessage(id), { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ sender:'owner', text: txt })}).then(()=>{ loadMessages(id); loadAllBookings(); });
}
