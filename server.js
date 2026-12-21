import express from 'express';
import https from 'https';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import os from 'os';
import * as model from './app/model.js';
import router from './app/router.js';
import backupRouter from './backup/router.js';
import { pushover } from './utils/pushover.js';
import { log } from './utils/log.js';
import { verifyAction, loginAction, protect } from './auth/index.js';

const app = express();

const HTTPS_PORT = parseInt(process.env.HTTPS_PORT) || 443;

// Konfiguration
app.set('view engine', 'pug');

app.set('views', path.join(path.resolve(), 'app', 'views'));
app.use(express.static(path.join(path.resolve(), 'public')));
app.use('/icons', express.static(path.join(path.resolve(), 'node_modules/bootstrap-icons/font')));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.locals.formatDate = (dateValue) => {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (isNaN(date.getTime())) return 'N/A';
  return date.toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })
};

app.locals.daysFromToday = (date) => {
  return Math.floor((new Date - new Date(date)) / 24 / 3600 / 1000);
};

// Datenbankverbindung
model.connect().catch(err => {
  log.error('Database connection failed:', err);
  process.exit(1);
});

try {
  const cassisUrl = process.env.CASSIS_URL;
  const result = await fetch(`${cassisUrl}/api/health`);
  const data = await result.json();
  if (data.healthy)
    log(`Cassis server at "${cassisUrl}".`);
  else
    throw new Error(`Cassis server not healthy.`)
} catch (error) {
  log.error(`Error accessing Cassis server:`, error);
  process.exit(1);
}

// Morgans Stream auf Winston log umleiten
app.use(morgan('short', { stream: { write: (message) => log.http(message.trim().replace('::ffff:', '')) } }));

// Routen
app.get('/verify', verifyAction);
app.post('/login', loginAction);
app.get('/api/health', healthAction);
app.use('/api/backups', protect, backupRouter);
app.use('/', protect, router);

const keyfile = path.join(process.env.CHECKLIB_SECRETS, process.env.CHECKLIB_KEYFILE);
const certfile = path.join(process.env.CHECKLIB_SECRETS, process.env.CHECKLIB_CERTFILE);

const options = {
  key: fs.readFileSync(keyfile),
  cert: fs.readFileSync(certfile),
};
https.createServer(options, app).listen(HTTPS_PORT, () => {
  log(`Https-Server is listening to https://${getLocalIp()}:${HTTPS_PORT}`)
});


//==== Helper ================================================================

const getLocalIp = () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1'; // Fallback auf localhost
};


async function healthAction(request, response) {
  try {
    //log.debug("healthAction");
    const count = await model.countItems();

    log.debug(`healthAction: ${request.protocol}-Server still healthy! (${count})`);
    response.status(200).json({ healthy: true, count });
  }
  catch (error) {
    const message = "CheckLib: Error on " + request.protocol + "-Server: " + error.message;
    log.error(message);
    pushover.syserror(message, "UNHEALTHY: Library Checker");
    if (error.stack) log.debug(error.stack);
    if (response) {
      response.status(500).json({ healthy: false, error: error.message });
    }
  }
}
