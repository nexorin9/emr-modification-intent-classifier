import fs from 'fs-extra';
import path from 'path';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

const LOG_LEVEL_NAMES = ['DEBUG', 'INFO', 'WARN', 'ERROR'];

const LOG_COLORS: Record<LogLevel, string> = {
  [LogLevel.DEBUG]: '\x1b[36m',   // Cyan
  [LogLevel.INFO]: '\x1b[32m',    // Green
  [LogLevel.WARN]: '\x1b[33m',    // Yellow
  [LogLevel.ERROR]: '\x1b[31m'    // Red
};

const RESET_COLOR = '\x1b[0m';

class Logger {
  private static instance: Logger;
  private logLevel: LogLevel = LogLevel.INFO;
  private logDir: string;
  private logFile: string;
  private enableFileLog: boolean = true;

  private constructor() {
    this.logDir = path.join(__dirname, '../../logs');
    this.logFile = path.join(this.logDir, 'app.log');
    this.ensureLogDir();
  }

  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private ensureLogDir(): void {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  public setLogLevel(level: LogLevel): void {
    this.logLevel = level;
  }

  public setEnableFileLog(enable: boolean): void {
    this.enableFileLog = enable;
  }

  private formatTimestamp(): string {
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  private formatMessage(level: LogLevel, message: string, ...args: unknown[]): string {
    const timestamp = this.formatTimestamp();
    const levelName = LOG_LEVEL_NAMES[level];
    const color = LOG_COLORS[level];
    const formattedArgs = args.length > 0 ? ' ' + args.map(arg =>
      typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
    ).join(' ') : '';
    return `${timestamp} [${color}${levelName}${RESET_COLOR}] ${message}${formattedArgs}`;
  }

  public log(level: LogLevel, message: string, ...args: unknown[]): void {
    if (level < this.logLevel) {
      return;
    }

    const formattedMessage = this.formatMessage(level, message, ...args);

    // Console output with color
    const color = LOG_COLORS[level];
    console.log(`${color}${formattedMessage}${RESET_COLOR}`);

    // File output without color codes
    if (this.enableFileLog) {
      this.logToFile(formattedMessage.replace(/\x1b\[[0-9;]*m/g, ''));
    }
  }

  public debug(message: string, ...args: unknown[]): void {
    this.log(LogLevel.DEBUG, message, ...args);
  }

  public info(message: string, ...args: unknown[]): void {
    this.log(LogLevel.INFO, message, ...args);
  }

  public warn(message: string, ...args: unknown[]): void {
    this.log(LogLevel.WARN, message, ...args);
  }

  public error(message: string, ...args: unknown[]): void {
    this.log(LogLevel.ERROR, message, ...args);
  }

  private logToFile(message: string): void {
    try {
      fs.appendFileSync(this.logFile, message + '\n', 'utf-8');
    } catch (err) {
      console.error('Failed to write to log file:', err);
    }
  }

  public clearLogFile(): void {
    try {
      fs.writeFileSync(this.logFile, '', 'utf-8');
    } catch (err) {
      console.error('Failed to clear log file:', err);
    }
  }
}

export const logger = Logger.getInstance();
export default logger;
