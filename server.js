"use strict";
const express=require("express");
const http=require("http");
const path=require("path");
const fs=require("fs");
const crypto=require("crypto");
const helmet=require("helmet");
const bcrypt=require("bcryptjs");
const jwt=require("jsonwebtoken");
const rateLimit=require("express-rate-limit");
const {Server}=require("socket.io");

const DATA_FILE=process.env.DATA_FILE||path.join(__dirname,"clipfame-data.json");
function loadStore(){
 try{const d=JSON.parse(fs.readFileSync(DATA_FILE,"utf8"));return {secret:d.secret||crypto.randomBytes(48).toString("hex"),users:d.users||[],chats:d.chats||[],messages:d.messages||[],nextUser:d.nextUser||1,nextChat:d.nextChat||1,nextMessage:d.nextMessage||1};}
 catch{return {secret:crypto.randomBytes(48).toString("hex"),users:[],chats:[],messages:[],nextUser:1,nextChat:1,nextMessage:1};}
}
const store=loadStore();
function save(){const tmp=DATA_FILE+".tmp";fs.writeFileSync(tmp,JSON.stringify(store));fs.renameSync(tmp,DATA_FILE);}
const app=express(),server=http.createServer(app),io=new Server(server,{maxHttpBufferSize:1e6});
app.disable("x-powered-by");
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","data:"],connectSrc:["'self'","ws:","wss:"],fontSrc:["'self'"]}}}));
app.use(express.json({limit:"1mb"}));
app.get("/",(_q,r)=>r.sendFile(path.join(__dirname,"index.html")));
for(const a of ["style.css","app.js","manifest.webmanifest","icon-192.png","icon-512.png"])app.get("/"+a,(_q,r)=>r.sendFile(path.join(__dirname,a)));
app.use("/api",rateLimit({windowMs:15*60*1000,limit:250,standardHeaders:true,legacyHeaders:false}));
const authLimit=rateLimit({windowMs:15*60*1000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:"Слишком много попыток. Попробуй позже."}});
const PORT=process.env.PORT||3000;
const clean=(v,n=120)=>typeof v==="string"?v.trim().slice(0,n):"";
const validUsername=s=>/^[\p{L}\p{N}_-]{3,24}$/u.test(s);
const validPassword=s=>typeof s==="string"&&s.length>=10&&s.length<=128;
const publicUser=u=>({id:u.id,username:u.username,display_name:u.display_name,bio:u.bio||"",avatar_data:u.avatar_data||"",created_at:u.created_at});
const tokenFor=u=>jwt.sign({sub:String(u.id)},store.secret,{expiresIn:"7d",issuer:"clipfame"});
function getToken(req){const h=req.headers.authorization||"";return h.startsWith("Bearer ")?h.slice(7):"";}
function fromToken(token){try{const p=jwt.verify(token,store.secret,{issuer:"clipfame"});return store.users.find(u=>String(u.id)===String(p.sub))||null;}catch{return null;}}
function requireAuth(req,res,next){const u=fromToken(getToken(req));if(!u)return res.status(401).json({error:"Нужно войти в аккаунт"});req.user=u;next();}
function members(c){return c.members||[];}
function canAccess(chatId,userId){const c=store.chats.find(x=>String(x.id)===String(chatId));return !!c&&members(c).map(String).includes(String(userId));}
function chatView(c,uid){const other=members(c).map(id=>store.users.find(u=>String(u.id)===String(id))).filter(Boolean).find(u=>String(u.id)!==String(uid));const last=store.messages.filter(m=>String(m.chat_id)===String(c.id)).sort((a,b)=>b.id-a.id)[0];return {id:c.id,title:c.title,kind:c.kind,last_message:last?.body||null,last_at:last?.created_at||null,peer:other?.username||null,peer_name:other?.display_name||null,peer_avatar:other?.avatar_data||""};}
app.get("/health",(_q,r)=>r.json({ok:true,db:false,storage:"local-file",app:"Clipfame"}));
app.post("/api/register",authLimit,async(req,res)=>{const username=clean(req.body.username,24).toLowerCase(),display=clean(req.body.displayName||req.body.username,32),password=req.body.password;if(!validUsername(username))return res.status(400).json({error:"Имя: 3–24 символа, буквы, цифры, _ или -"});if(!validPassword(password))return res.status(400).json({error:"Пароль должен содержать минимум 10 символов"});if(store.users.some(u=>u.username===username))return res.status(409).json({error:"Это имя уже занято"});try{const u={id:store.nextUser++,username,display_name:display||username,bio:"",avatar_data:"",password_hash:await bcrypt.hash(password,12),created_at:new Date().toISOString()};store.users.push(u);save();res.status(201).json({token:tokenFor(u),user:publicUser(u)});}catch(e){console.error(e);res.status(500).json({error:"Не удалось создать аккаунт"});}});
app.post("/api/login",authLimit,async(req,res)=>{const username=clean(req.body.username,24).toLowerCase(),u=store.users.find(x=>x.username===username);if(!u||!await bcrypt.compare(String(req.body.password||""),u.password_hash))return res.status(401).json({error:"Неверное имя или пароль"});res.json({token:tokenFor(u),user:publicUser(u)});});
app.get("/api/me",requireAuth,(req,res)=>res.json({user:publicUser(req.user)}));
app.get("/api/profile",requireAuth,(req,res)=>res.json({user:publicUser(req.user)}));
app.patch("/api/profile",requireAuth,(req,res)=>{const username=clean(req.body.username,24).toLowerCase(),display=clean(req.body.displayName,32),bio=clean(req.body.bio,160),avatar=typeof req.body.avatarData==="string"?req.body.avatarData:"";if(!validUsername(username))return res.status(400).json({error:"Юзернейм: 3–24 символа, буквы, цифры, _ или -"});if(!display)return res.status(400).json({error:"Укажи имя профиля"});if(store.users.some(u=>u.username===username&&u.id!==req.user.id))return res.status(409).json({error:"Этот юзернейм уже занят"});if(avatar&&(!/^data:image\/(png|jpeg|webp);base64,/.test(avatar)||avatar.length>750000))return res.status(400).json({error:"Аватар должен быть PNG, JPEG или WebP не больше примерно 500 КБ"});Object.assign(req.user,{username,display_name:display,bio,avatar_data:avatar});save();res.json({user:publicUser(req.user)});});
app.get("/api/users",requireAuth,(req,res)=>{const q=clean(req.query.q,24).toLowerCase();if(q.length<2)return res.json({users:[]});res.json({users:store.users.filter(u=>u.id!==req.user.id&&u.username.startsWith(q)).sort((a,b)=>a.username.localeCompare(b.username)).slice(0,20).map(publicUser)});});
app.get("/api/chats",requireAuth,(req,res)=>res.json({chats:store.chats.filter(c=>canAccess(c.id,req.user.id)).map(c=>chatView(c,req.user.id)).sort((a,b)=>new Date(b.last_at||0)-new Date(a.last_at||0))}));
app.post("/api/chats/direct",requireAuth,(req,res)=>{const username=clean(req.body.username,24).toLowerCase(),peer=store.users.find(u=>u.username===username);if(!peer||peer.id===req.user.id)return res.status(404).json({error:"Пользователь не найден"});let c=store.chats.find(x=>x.kind==="direct"&&members(x).length===2&&canAccess(x.id,req.user.id)&&members(x).includes(peer.id));if(!c){c={id:store.nextChat++,title:peer.username,kind:"direct",created_by:req.user.id,members:[req.user.id,peer.id],created_at:new Date().toISOString()};store.chats.push(c);save();}res.json({chatId:c.id});});
app.post("/api/chats/group",requireAuth,(req,res)=>{const title=clean(req.body.title,60),ids=Array.isArray(req.body.members)?req.body.members.slice(0,30).map(Number):[];if(title.length<2)return res.status(400).json({error:"Название группы слишком короткое"});const valid=[...new Set([req.user.id,...ids])].filter(id=>store.users.some(u=>u.id===id));const c={id:store.nextChat++,title,kind:"group",created_by:req.user.id,members:valid,created_at:new Date().toISOString()};store.chats.push(c);save();res.status(201).json({chatId:c.id});});
app.get("/api/chats/:id/messages",requireAuth,(req,res)=>{if(!canAccess(req.params.id,req.user.id))return res.status(403).json({error:"Нет доступа к этому чату"});const before=Number(req.query.before)||Number.MAX_SAFE_INTEGER;const messages=store.messages.filter(m=>String(m.chat_id)===String(req.params.id)&&m.id<before).sort((a,b)=>a.id-b.id).slice(-60).map(m=>{const u=store.users.find(x=>x.id===m.user_id);return {...m,username:u?.username||"unknown",display_name:u?.display_name||"Удалённый пользователь",avatar_data:u?.avatar_data||""};});res.json({messages});});
app.post("/api/logout",(_q,r)=>r.json({ok:true}));
const online=new Map();
io.use((socket,next)=>{const u=fromToken(socket.handshake.auth?.token||"");if(!u)return next(new Error("unauthorized"));socket.user=u;next();});
io.on("connection",socket=>{const uid=String(socket.user.id);if(!online.has(uid))online.set(uid,new Set());online.get(uid).add(socket.id);const presence=()=>io.emit("presence",[...online.keys()]);presence();socket.on("join-chat",chatId=>{if(!canAccess(chatId,socket.user.id))return;for(const room of socket.rooms)if(room.startsWith("chat:"))socket.leave(room);socket.join("chat:"+chatId);socket.data.chatId=String(chatId);});socket.on("send-message",data=>{const chatId=String(data?.chatId||""),body=clean(data?.body,4000);if(!/^\d+$/.test(chatId)||!body||!canAccess(chatId,socket.user.id))return;const m={id:store.nextMessage++,chat_id:Number(chatId),user_id:socket.user.id,body,created_at:new Date().toISOString()};store.messages.push(m);save();io.to("chat:"+chatId).emit("new-message",{...m,username:socket.user.username,display_name:socket.user.display_name,avatar_data:socket.user.avatar_data||""});});socket.on("typing",chatId=>{if(socket.data.chatId===String(chatId))socket.to("chat:"+chatId).emit("typing",{username:socket.user.username,chatId:String(chatId)});});socket.on("disconnect",()=>{const set=online.get(uid);if(set){set.delete(socket.id);if(!set.size)online.delete(uid);}presence();});});
server.listen(PORT,"0.0.0.0",()=>console.log("Clipfame started on "+PORT));
