"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Module = require("node:module");
const { EventEmitter } = require("node:events");
const root=path.resolve(__dirname,'..');

test('database connection is shared by concurrent callers and exposes transactions',async()=>{
  let connections=0,closed=0;const db={};class MongoClient{constructor(uri){assert.equal(uri,'mongodb://test.invalid');}async connect(){connections++;await Promise.resolve();}db(name){assert.equal(name,'grootx');return db;}startSession(){}async close(){closed++;}}
  const module={exports:{}};const context={module,exports:module.exports,require:()=>({MongoClient}),process:{env:{MONGO_URI:'mongodb://test.invalid'}},console:{log(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'database.js'),'utf8'),context);
  const results=await Promise.all(Array.from({length:20},()=>module.exports()));assert.equal(connections,1);assert(results.every(x=>x===db));assert.equal(typeof db.client.startSession,'function');await module.exports.close();assert.equal(closed,1);
});
test('database connection failure closes the failed client and permits retry',async()=>{
  let attempts=0,closed=0;class MongoClient{async connect(){if(++attempts===1)throw Error('test failure');}db(){return{};}startSession(){}async close(){closed++;}}
  const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'database.js'),'utf8'),{module,exports:module.exports,require:()=>({MongoClient}),process:{env:{MONGO_URI:'mongodb://test.invalid'}},console:{log(){}}});
  await assert.rejects(()=>module.exports(),/test failure/);await module.exports();assert.equal(attempts,2);assert.equal(closed,1);
});
test('database missing environment variable gives an actionable error',async()=>{
  const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'database.js'),'utf8'),{module,exports:module.exports,require:()=>({MongoClient:class{}}),process:{env:{}},console:{log(){}}});await assert.rejects(()=>module.exports(),/Set MONGO_URI/);
});

for (const enabled of [false, true]) test(`entry point loads all commands, autodrops=${enabled}, and dispatches slash once`,async()=>{
  const discord=require('discord.js');const canvas=require('canvas');const oldRegister=canvas.registerFont;canvas.registerFont=()=>{};
  const originalLoad=Module._load;let connected=0,autodropLoads=0,loginCalls=0;
  const db={collection(name){return{async findOne(){return name==='debuts'?{completedAt:1}:null;},find(){return{async toArray(){return[];},async *[Symbol.asyncIterator](){}};}};}};
  const connectDB=async()=>{connected++;return db;};connectDB.close=async()=>{};
  Module._load=function(request,parent,...args){if(request==='../database' && parent?.filename.startsWith(root))return connectDB;return originalLoad.call(this,request,parent,...args);};
  class Client extends EventEmitter{constructor(){super();this.guilds={cache:new discord.Collection()};this.users={fetch:async()=>({send:async()=>{}})};this.user={id:'123456789012345678',tag:'TestBot',setPresence(){}};this.ws={ping:1};}async login(token){assert.equal(token,'test-token');loginCalls++;}async destroy(){}}
  class Message{createMessageComponentCollector(){return{};}}
  class InteractionCollector{collect(){return'id';}}
  const localRequire=Module.createRequire(path.join(root,'index.js'));
  const processStub={env:{TOKEN:'test-token',ENABLE_AUTODROPS:String(enabled)},on(){},exitCode:0};
  let instance;const IndexClient=class extends Client{constructor(...a){super(...a);instance=this;}};
  const requireIndex=request=>{
    if(request==='dotenv')return{config(){}};
    if(request==='./database')return connectDB;
    if(request==='discord.js')return{...discord,Client:IndexClient,Message,InteractionCollector};
    if(request==='express')return()=>({use(){},post(){},listen(){throw Error('Webhook should be disabled without auth');}});
    if(request==='@top-gg/sdk')return{Api:class{async postStats(){}}};
    if(request==='./systems/autoDrop'){autodropLoads++;return () => ({stop(){}});}
    return localRequire(request);
  };
  const context={require:requireIndex,__dirname:root,console:{log(){},warn(){},error(){}},process:processStub,setInterval(){return 0;},setTimeout,clearTimeout,Buffer};
  try{
    vm.runInNewContext(fs.readFileSync(path.join(root,'index.js'),'utf8'),context,{filename:'index.js'});
    assert.equal(loginCalls,1);assert.equal(instance.commands.size,88);
    await instance.listeners('clientReady')[0]();assert.equal(autodropLoads,enabled?1:0);assert.equal(processStub.exitCode,0);
    const sent=[];let defers=0;
    const interaction={commandName:'ping',user:{id:'u1',bot:false},client:instance,createdTimestamp:Date.now(),deferred:false,replied:false,
      isChatInputCommand:()=>true,async deferReply(){defers++;this.deferred=true;},async reply(){throw Error('Initial reply should be normalized after deferral');},async editReply(p){this.replied=true;sent.push(p);return{};},async followUp(p){sent.push(p);}};
    await instance.listeners('interactionCreate')[0](interaction);assert.equal(defers,1);assert.equal(sent.length,1);assert.equal(sent[0].embeds[0].data.title,'🏓 Pong!');assert(connected>0);
  }finally{Module._load=originalLoad;canvas.registerFont=oldRegister;}
});

test('slash deployment supports explicit global and guild scopes without API writes',()=>{
  const canvas=require('canvas');const original=canvas.registerFont;canvas.registerFont=()=>{};
  try{
    const script=require('../scripts/register-commands');assert.equal(script.scope(['--global'],{GUILD_ID:'123456789012345678'}),null);assert.equal(script.scope(['--guild','123456789012345678'],{}),'123456789012345678');assert.throws(()=>script.scope(['--global','--guild','123456789012345678']),/Choose/);assert.throws(()=>script.scope(['--guild']),/Provide/);assert.equal(script.definitions().length,88);
  }finally{canvas.registerFont=original;}
});
