import http from 'http';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import apiRoutes from './src/infrastructure/routes/index.routes.js';
import errorHandler from './src/infrastructure/middlewares/error.middleware.js';
import { initWebSocketServer } from './src/infrastructure/websocket/socketServer.js';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/test', (req, res) => {
  res.json({ message: 'El backend de Node.js funciona correctamente' });
});

app.use('/api', apiRoutes);
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);
initWebSocketServer(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor backend y WebSocket corriendo en http://localhost:${PORT}`);
});
