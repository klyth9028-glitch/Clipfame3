const $=id=>document.getElementById(id);let mode="login",token=localStorage.getItem("cf-token")||"",me=null,socket=null,currentChat=null,chats=[],avatarData="";
const api=async(url,opts={})=>{const r=await fetch(url,{...opts,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(opts.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||"Ошибка запроса");return d};
function toast(t){$("toast").textContent=t;$("toast").style.opacity=1;setTimeout(()=>$("toast").style.opacity=0,2200)}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));$("auth-submit").textContent=mode==="login"?"Войти":"Создать аккаунт";$("display").classList.toggle("hidden",mode!=="register");$("display-label").classList.toggle("hidden",mode!=="register");$("auth-error").textContent=""});
$("auth-submit").onclick=async()=>{try{$("auth-error").textContent="";const body={username:$("username").value.trim(),password:$("password").value,displayName:$("display").value.trim()};const d=await api("/api/"+(mode==="login"?"login":"register"),{method:"POST",body:JSON.stringify(body)});token=d.token;localStorage.setItem("cf-token",token);await boot()}catch(e){$("auth-error").textContent=e.message}};
$("password").onkeydown=e=>{if(e.key==="Enter")$("auth-submit").click()};
async function boot(){try{const d=await api("/api/me");me=(await api("/api/profile")).user;$("auth").classList.add("hidden");$("messenger").classList.remove("hidden");$("myname").textContent="@"+me.username;connectSocket();await loadChats()}catch(e){token="";localStorage.removeItem("cf-token");$("auth").classList.remove("hidden")}}
function connectSocket(){if(socket)socket.disconnect();socket=io({auth:{token}});socket.on("connect",()=>$("net").textContent="● В сети");socket.on("disconnect",()=>$("net").textContent="● Нет соединения");socket.on("connect_error",()=>toast("Сессия недействительна — войди снова"));socket.on("new-message",m=>{if(String(m.chat_id)===String(currentChat))addMessage(m);loadChats()});socket.on("typing",d=>{if(String(d.chatId)===String(currentChat)){$("typing").textContent="@"+d.username+" печатает…";setTimeout(()=>$("typing").textContent="",1400)}});socket.on("chat-error",toast)}
async function loadChats(){const d=await api("/api/chats");chats=d.chats;renderChats()}
function renderChats(){$("chat-list").innerHTML="";chats.forEach(c=>{const b=document.createElement("button");b.className="chat-item"+(String(c.id)===String(currentChat)?" active":"");const av=document.createElement("span");av.className="avatar";if(c.kind==="direct"&&c.peer_avatar){av.style.backgroundImage=`url("${c.peer_avatar}")`;av.style.backgroundSize="cover";av.textContent=""}else av.textContent=c.kind==="group"?"#":(c.peer_name||c.peer||c.title).slice(0,1).toUpperCase();const wrap=document.createElement("span"),title=document.createElement("b"),sub=document.createElement("small");title.textContent=c.kind==="direct"?(c.peer_name||c.peer||c.title):c.title;sub.textContent=c.last_message|| (c.kind==="group"?"Группа":"Личный чат");wrap.append(title,sub);b.append(av,wrap);b.onclick=()=>openChat(c);$("chat-list").append(b)})}
async function openChat(c){currentChat=String(c.id);$("blank").classList.add("hidden");$("conversation").classList.remove("hidden");$("conv-title").textContent=c.kind==="direct"?(c.peer||c.title):c.title;$("messages").innerHTML="";socket.emit("join-chat",currentChat);const d=await api(`/api/chats/${currentChat}/messages`);d.messages.forEach(addMessage);renderChats()}
function addMessage(m){if($("messages").querySelector(`[data-id="${m.id}"]`))return;const el=document.createElement("div");el.className="bubble"+(String(m.username)===me.username?" mine":"");el.dataset.id=m.id;const s=document.createElement("div");s.className="sender";if(m.avatar_data){s.textContent="";s.style.cssText=`width:26px;height:26px;border-radius:50%;background:url("${m.avatar_data}") center/cover;display:inline-block;vertical-align:middle;margin-right:6px`}else s.textContent=m.display_name||m.username;const b=document.createElement("div");b.className="body";b.textContent=m.body;const t=document.createElement("time");t.textContent=new Date(m.created_at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});el.append(s,b,t);$("messages").append(el);$("messages").scrollTop=$("messages").scrollHeight}
$("composer").onsubmit=e=>{e.preventDefault();const body=$("message").value.trim();if(body&&currentChat){socket.emit("send-message",{chatId:currentChat,body});$("message").value=""}};
$("message").oninput=()=>{if(currentChat)socket.emit("typing",currentChat)};
let searchTimer;$("search").oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(searchUsers,300)};
async function searchUsers(){const q=$("search").value.trim();$("search-results").innerHTML="";if(q.length<2)return;try{const d=await api("/api/users?q="+encodeURIComponent(q));d.users.forEach(u=>{const b=document.createElement("button");b.className="result";const av=document.createElement("span");av.className="avatar";av.textContent=u.username[0].toUpperCase();const t=document.createElement("span"),n=document.createElement("b"),s=document.createElement("small");n.textContent=u.display_name;s.textContent="@"+u.username;t.append(n,s);b.append(av,t);b.onclick=async()=>{try{const x=await api("/api/chats/direct",{method:"POST",body:JSON.stringify({username:u.username})});await loadChats();const c=chats.find(c=>String(c.id)===String(x.chatId));if(c)openChat(c)}catch(e){toast(e.message)}};$("search-results").append(b)})}catch(e){toast(e.message)}}
$("new-group").onclick=async()=>{const title=prompt("Название группы");if(!title)return;const names=(prompt("Имена участников через запятую (username), можно оставить пустым")||"").split(",").map(x=>x.trim()).filter(Boolean);try{let ids=[];for(const username of names){const d=await api("/api/users?q="+encodeURIComponent(username));const u=d.users.find(x=>x.username===username.toLowerCase());if(u)ids.push(u.id)}const d=await api("/api/chats/group",{method:"POST",body:JSON.stringify({title,members:ids})});await loadChats();const c=chats.find(x=>String(x.id)===String(d.chatId));if(c)openChat(c)}catch(e){toast(e.message)}};
$("logout").onclick=()=>{token="";localStorage.removeItem("cf-token");if(socket)socket.disconnect();location.reload()};

function openProfile(){
 $("profile-modal").classList.remove("hidden");
 $("profile-username").value=me.username||"";
 $("profile-display").value=me.display_name||"";
 $("profile-bio").value=me.bio||"";
 avatarData=me.avatar_data||"";
 $("avatar-preview").src=avatarData||"";
 $("profile-title").textContent=me.display_name||me.username;
 $("profile-handle").textContent="@"+me.username;
 $("profile-error").textContent="";
}
$("edit-profile").onclick=openProfile;
$("close-profile").onclick=()=>$("profile-modal").classList.add("hidden");
$("avatar-file").onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>500*1024){$("profile-error").textContent="Выбери PNG, JPEG или WebP до 500 КБ";e.target.value="";return}
 const reader=new FileReader();reader.onload=()=>{avatarData=reader.result;$("avatar-preview").src=avatarData};reader.readAsDataURL(file);
};
$("save-profile").onclick=async()=>{
 try{
  const d=await api("/api/profile",{method:"PATCH",body:JSON.stringify({
   username:$("profile-username").value,displayName:$("profile-display").value,
   bio:$("profile-bio").value,avatarData
  })});
  me=d.user;$("myname").textContent=me.display_name+"  @"+me.username;
  $("profile-modal").classList.add("hidden");await loadChats();toast("Профиль сохранён");
 }catch(e){$("profile-error").textContent=e.message}
};

if(token)boot();
