import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.routes.js';
import scanRoutes from './routes/scan.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/health', healthRoutes);
app.use('/scan', scanRoutes);

app.use(errorHandler);

export default app;