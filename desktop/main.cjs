// Serve the packaged static UI from a secure loopback origin. No public listener,
// no renderer Node.js access, and microphone access restricted to this window.
const { app, BrowserWindow, session, systemPreferences } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/detection.js': ['detection.js', 'text/javascript; charset=utf-8'],
  '/show.js': ['show.js', 'text/javascript; charset=utf-8'],
  '/fireworks.js': ['fireworks.js', 'text/javascript; charset=utf-8'],
  '/glow.js': ['glow.js', 'text/javascript; charset=utf-8'],
};
let server, origin, window;
function startServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      const file = files[req.url?.split('?')[0]];
      if (req.headers.host !== new URL(origin || 'http://127.0.0.1').host ||
          !file || !['GET','HEAD'].includes(req.method)) {
        res.writeHead(404);res.end();return;
      }
      res.writeHead(200, {
        'Content-Type':file[1],
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'",
        'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff',
      });
      if(req.method==='HEAD'){res.end();return;}
      const stream=fs.createReadStream(path.join(__dirname,'..','dist',file[0]));
      stream.on('error',()=>res.destroy());
      stream.pipe(res);
    });
    server.once('error', reject);
    server.listen(0,'127.0.0.1',()=>{
      origin='http://127.0.0.1:'+server.address().port;
      resolve();
    });
  });
}
function isLocal(url) {
  try {return new URL(url).origin===origin;} catch {return false;}
}
function openWindow(){
  const ses=session.defaultSession;
  ses.setPermissionCheckHandler((contents,permission,requestingOrigin,details)=>
    contents===window?.webContents && permission==='media' &&
    isLocal(requestingOrigin) && details.mediaType==='audio');
  ses.setPermissionRequestHandler(async (contents,permission,callback,details)=>{
    if(contents!==window?.webContents || permission!=='media' ||
        !isLocal(details.requestingUrl || contents.getURL()) ||
        !details.mediaTypes?.length || !details.mediaTypes.every(t=>t==='audio')){
      callback(false);return;
    }
    try{
      const granted=process.platform!=='darwin' || await systemPreferences.askForMediaAccess('microphone');
      callback(granted);
    }catch{callback(false);}
  });
  window=new BrowserWindow({width:1360,height:880,minWidth:760,minHeight:500,
    title:'Claude Community 掌聲煙火',
    backgroundColor:'#121019',
    webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,backgroundThrottling:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',(event,url)=>{if(!isLocal(url))event.preventDefault()});
  window.on('closed',()=>{window=null});
  window.loadURL(origin).catch(console.error);
}
app.whenReady().then(async()=>{
  await startServer();openWindow();
  app.on('activate',()=>{if(!window)openWindow()});
}).catch(err=>{console.error(err);app.quit()});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>server?.close());
