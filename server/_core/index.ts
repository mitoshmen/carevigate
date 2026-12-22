import {setDefaultResultOrder} from "node:dns";
import { logTelegramSetup } from "../telegramSettings";
import {setDefaultAutoSelectFamily} from "node:net";
// Render egress has no IPv6 route, and Node's happy-eyeballs gives up after 250 ms per address:
// api.telegram.org (Europe) is slower than that from Singapore, so connect over IPv4 directly.
setDefaultResultOrder("ipv4first");
setDefaultAutoSelectFamily(false);
import {registerClinicDesk} from "../clinicDesk";
import { registerReviewRoutes } from "../clinicReviews";
import { registerClinicAnalytics } from "../clinicAnalytics";
import { registerMedicationRoutes } from "../medications";
import { registerFamilyDocumentRoutes } from "../familyDocuments";
import { registerRunningLate } from "../runningLate";
import {registerPublicRoutes} from '../publicRoutes';
import {registerHospitalRoutes} from '../hospital';
import {registerVisitCompanion} from '../visitCompanion';
import{registerFamilySchedule}from'../familySchedule';
import {createApiLimiter,createApiConcurrency,securityHeaders,blockPrivateFiles,canonicalPublicHost} from '../security';
import {registerLifePlan} from '../lifePlan';
import {registerSmileRoutes} from '../smile';
import {registerClinicalRoutes} from '../clinicalWorkflow';
import {registerNotificationRoutes,startNotificationWorker} from '../notifications';
import {registerClinicRouteRoutes} from '../clinicRoute';
import {registerPharmacyRoutes} from '../pharmacies';
import {imageReview,imageAdmission} from '../imageReview';
import {registerCareRoutes} from '../patientCare';
import { registerDiaryRoutes } from "../diary";
import {registerAppointmentRoutes} from '../appointments';
import "dotenv/config";
import { config as loadPrivateOwnerConfig } from "dotenv";
loadPrivateOwnerConfig({path:".env.owner"});
import { registerOwnerRoutes } from "../ownerAuth";
import express from "express";
import path from "node:path";
import { createServer } from "http";
import { patientChat, patientTranscribe } from "../patientChat";
import { careTriage } from "../careTriage";
import { registerQrRoutes } from "../emailTemplate";
import { dentalProxy } from "../dentalProxy";
import { blockPanoramic, xrayPausedResponse } from "../xrayPause";
import { registerPrivacyRoutes } from "../privacyRoutes";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { requireSameOrigin, requirePatientAI, registerSocialAuthRoutes } from "../socialAuth";
import { registerEmailAuthRoutes } from "../emailAuth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  // Render's single ingress proxy appends the client address; never trust arbitrary chains.
  if(process.env.NODE_ENV==='production')app.set('trust proxy',1);
  app.use(securityHeaders());
  app.use(blockPrivateFiles);
  app.use(canonicalPublicHost);
  app.use('/api',createApiLimiter(),createApiConcurrency());
  app.use('/download',createApiLimiter({limit:20}));
  app.post("/api/dental/chat", requireSameOrigin, requirePatientAI, express.json({limit:"192kb"}), patientChat);
  registerQrRoutes(app);
  app.post("/api/dental/triage", requireSameOrigin, requirePatientAI, express.json({limit:"16kb"}), careTriage);
  app.post("/api/dental/transcribe", requireSameOrigin, requirePatientAI, express.json({limit:"2mb"}), patientTranscribe);
  // X-ray review waits for the Ministry of Health reply: patients get photo review only; the owner panel keeps the research detector.
  app.get("/api/dental/image-review/config", (_req,res)=>res.set("Cache-Control","no-store").json({xrayPaused:true,yoloResearchEnabled:false,experimentalDetectorEnabled:false,defaultEngine:"visual",toothMaskEnabled:false,panoramicDefaultEngine:"visual"}));
  app.post("/api/dental/image-review", requireSameOrigin, requirePatientAI, imageAdmission, express.json({limit:"5mb"}), blockPanoramic, imageReview);
  app.get('/api/dental/detector',xrayPausedResponse);
  app.post('/api/dental/detector/preview',xrayPausedResponse);
  const inferenceRouter=express.Router();
  inferenceRouter.post('/detect',xrayPausedResponse);
  inferenceRouter.post('/report',xrayPausedResponse);
  inferenceRouter.get('/health',dentalProxy);
  app.use('/api/dental',inferenceRouter);
  app.use('/api/dental',(_req,res)=>res.status(404).json({error:'Неизвестный endpoint.'}));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "64kb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  app.get('/download/mobile-source',(_req,res)=>res.download(path.resolve(process.cwd(),process.env.NODE_ENV==='production'?'dist/public/downloads/Dental-X-AI-mobile-source.zip':'client/public/downloads/Dental-X-AI-mobile-source.zip'),'Dental-X-AI-mobile-source.zip'));
  app.get('/download/dental-x.html', (_req, res) => {
    res.download(path.resolve(process.cwd(), process.env.NODE_ENV === 'production' ? 'dist/public/downloads/Dental-X.html' : 'client/public/downloads/Dental-X.html'), 'Dental-X.html');
  });
  registerPublicRoutes(app);
  registerClinicRouteRoutes(app);
  registerPharmacyRoutes(app);
  registerAppointmentRoutes(app);
  registerClinicDesk(app);
  registerReviewRoutes(app);
  registerClinicAnalytics(app);
  registerMedicationRoutes(app);
  registerFamilyDocumentRoutes(app);
  registerRunningLate(app);
  registerHospitalRoutes(app);
  registerVisitCompanion(app);
  registerCareRoutes(app);
  registerDiaryRoutes(app);
  registerClinicalRoutes(app);
  registerSmileRoutes(app);
  registerLifePlan(app);
  registerFamilySchedule(app);
  registerNotificationRoutes(app);
  registerOwnerRoutes(app);
  registerPrivacyRoutes(app);
  registerSocialAuthRoutes(app);
  registerEmailAuthRoutes(app);
  registerOAuthRoutes(app);
  app.use(
    "/api/trpc",
    (req, res, next) => ['GET','HEAD','OPTIONS'].includes(req.method) ? next() : requireSameOrigin(req,res,next),
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Unknown API paths must never fall through to the HTML SPA shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Маршрут API не найден. Проверьте адрес сервера Dental-X.' });
  });
  app.use('/api', (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = (error as { status?: number })?.status;
    res.status(status === 413 ? 413 : status === 400 ? 400 : 500).json({
      error: status === 413 ? 'Запрос слишком большой.' : status === 400 ? 'Некорректный формат запроса.' : 'Сервер временно не смог обработать запрос.',
    });
  });
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.requestTimeout=30000;
  server.headersTimeout=15000;
  server.keepAliveTimeout=5000;
  server.maxRequestsPerSocket=200;
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => { console.log(`Server listening on port ${port}`); startNotificationWorker(); void logTelegramSetup().catch(()=>{}); });
}

startServer().catch(error => { console.error(error); process.exit(1); });
