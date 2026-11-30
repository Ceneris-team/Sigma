import * as express from 'express';
import { exec } from 'child_process';
const app = express();
app.get('/qa-poc', (req, res) => {
  exec('ls ' + req.query.dir);
  res.send('<p>' + req.query.nombre + '</p>');
});
export default app;
