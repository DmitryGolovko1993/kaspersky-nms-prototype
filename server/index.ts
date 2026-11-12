import { createApplication } from './app.js';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { releaseVersion } from './release.js';
const {app,diagnostics}=createApplication();
const port=Number(process.env.PORT||4173);
const server=app.listen(port,'127.0.0.1',()=>{
  const url=`http://127.0.0.1:${port}`;
  console.log(`Kaspersky NMS — Прототип ${releaseVersion}\n${url}\nОстановка: Ctrl+C`);
  if(!diagnostics.persistent) console.log('Диагностика доступна только в памяти: не удалось записать файлы.');
  if(process.argv.includes('--open') && process.platform==='win32') spawn('cmd.exe',['/c','start','',url],{windowsHide:true,stdio:'ignore'}).on('error',()=>console.log(`Откройте вручную: ${url}`));
});
server.on('error',(error:NodeJS.ErrnoException)=>{console.error(error.code==='EADDRINUSE'?`Порт ${port} занят. Остановите предыдущий экземпляр или задайте PORT.`:'Не удалось запустить локальный сервер.');process.exitCode=1;});
for(const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,()=>{diagnostics.record({action:'shutdown',component:'server',requestId:randomUUID()});server.close(()=>process.exit(0));});
