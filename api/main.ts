import 'reflect-metadata';
import {BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Req, Res, UnauthorizedException} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {NestExpressApplication} from '@nestjs/platform-express';
import {randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import {existsSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Request, Response} from 'express';
import {z} from 'zod';
import {certificateReasons, Application, benefits, caregiver, defaultEnrollmentYear, Enrollment, enrollmentYearLimits, family, Field, formatRut, guardian, health, housing, meal, Role, rutCharacters, statuses, student, User, Values} from '../shared/enrollment';
import {makeCertificate, makePdf} from './pdf';

const localDate = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Santiago'}).format(new Date());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
function validRut(value: string) {
  if (!/^[0-9Kk.\s-]+$/.test(value)) return false;
  const rut = rutCharacters(value);
  if (!/^\d{1,9}[\dK]$/.test(rut) || Number(rut.slice(0, -1)) === 0) return false;
  const sum = [...rut.slice(0, -1)].reverse().reduce((total, digit, i) => total + Number(digit) * (2 + i % 6), 0);
  return rut.at(-1) === '0123456789K'[(11 - sum % 11) % 11];
}
function fields(definitions: Field[]) {
  return z.object(Object.fromEntries(definitions.map(field => {
    let value: z.ZodType<string> = z.string().trim().min(1).max(field.type === 'textarea' ? 350 : 120);
    if (field.options) value = value.refine(input => field.options!.includes(input));
    if (field.key === 'rut') value = value.refine(validRut).transform(formatRut);
    if (field.type === 'tel') value = value.refine(input => /^\+569\d{8}$/.test(input));
    if (field.type === 'date') value = date.refine(input => input <= localDate());
    if (field.type === 'number') value = value.refine(input => /^\d{1,12}$/.test(input));
    return [field.key, field.required ? value : z.union([z.literal(''), value]).default('')];
  })));
}
const enrollmentYear = z.number().int().min(enrollmentYearLimits.min).max(enrollmentYearLimits.max);
function fieldsWithConditionalDetails(definitions: Field[]) {
  return fields(definitions).transform((values, context): Record<string, string> => {
    for (const {key, requiredWhenYes} of definitions) {
      if (!requiredWhenYes) continue;
      if (values[requiredWhenYes] !== 'Sí') values[key] = '';
      else if (!values[key]) context.addIssue({code: 'custom', path: [key], message: 'Completa el detalle de la respuesta.'});
    }
    return values;
  });
}
const application = z.object({
  year: enrollmentYear,
  caregiver: fields(caregiver), family: z.array(fields(family)).max(2).refine(
    parents => new Set(parents.map(parent => parent.role)).size === parents.length,
    {message: 'Ingresa una ficha por cada progenitor.'}),
  primaryGuardian: fields(guardian),
  alternateGuardian: fields(guardian),
  housing: fields(housing), benefits: fieldsWithConditionalDetails(benefits),
  students: z.array(fieldsWithConditionalDetails([...student, ...health, {key: 'photoConsent', label: 'Autorización de fotografías', options: ['Sí', 'No']}])).min(1).max(12).refine(
    students => new Set(students.map(person => rutCharacters(person.rut).replace(/^0+/, ''))).size === students.length,
    {message: 'Cada estudiante debe tener un RUT distinto.'}),
  meal: fields(meal), acknowledged: z.literal(true), mealUseAccepted: z.boolean().default(false),
}).refine(
  input => input.meal.meal !== 'Sí' || input.mealUseAccepted,
  {path: ['mealUseAccepted'], message: 'Confirma el compromiso de uso del Programa de Alimentación Escolar.'},
).transform(input => ({...input, mealUseAccepted: input.meal.meal === 'Sí' && input.mealUseAccepted}));
const changes = z.record(z.string()).optional();
const enrollmentChanges = z.object({
  year: enrollmentYear.optional(),
  caregiver: changes, primaryGuardian: changes, alternateGuardian: changes,
  family: z.object({Padre: changes, Madre: changes}).optional(),
  housing: changes, benefits: changes, student: changes, meal: changes,
}).strict();

function applyFieldChanges(current: Values, patch: Values | undefined, definitions: Field[]): Values {
  if (!patch) return current;
  const changed = definitions.filter(field => Object.hasOwn(patch, field.key));
  if (changed.length !== Object.keys(patch).length) throw new BadRequestException('Hay campos que no se pueden editar.');
  const values = {...current, ...validate(fields(changed), patch)};
  for (const {key, requiredWhenYes, label} of definitions) {
    if (!requiredWhenYes || !(Object.hasOwn(patch, key) || Object.hasOwn(patch, requiredWhenYes))) continue;
    if (values[requiredWhenYes] === 'Sí' && !values[key]) throw new BadRequestException('Completa el campo «' + label + '».');
    if (values[requiredWhenYes] === 'No') values[key] = '';
  }
  return values;
}
const account = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  role: z.enum(['admin', 'staff']),
  active: z.boolean(),
  password: z.string().min(12).max(128),
});
function validate<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException(result.error.issues.map(issue => issue.path.join('.') || 'Datos incompletos o inválidos'));
  return result.data;
}
function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const cookie = {httpOnly: true, sameSite: 'strict' as const, secure: process.env.NODE_ENV === 'production', path: '/api'};
type AccountRow = Omit<User, 'active'> & {active: number; password: string};
const publicUser = ({password, active, ...user}: AccountRow): User => ({...user, active: Boolean(active)});

@Injectable()
class Store {
  readonly db: DatabaseSync;
  readonly dummy = hashPassword(randomUUID());
  constructor() {
    const dir = resolve(process.env.DATA_DIR || 'data');
    mkdirSync(dir, {recursive: true, mode: 0o700});
    this.db = new DatabaseSync(resolve(dir, 'enrollments.sqlite'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, role TEXT, active INTEGER, password TEXT);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires INTEGER);
      CREATE TABLE IF NOT EXISTS enrollment_settings (id INTEGER PRIMARY KEY CHECK(id = 1), year INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS certificate_counter (id INTEGER PRIMARY KEY CHECK(id = 1), last_folio INTEGER NOT NULL);
      INSERT OR IGNORE INTO certificate_counter VALUES (1, 0);
      CREATE TABLE IF NOT EXISTS enrollments (id TEXT PRIMARY KEY, submitted_at TEXT, enrollment_date TEXT, status TEXT, application TEXT);
    `);
    this.db.prepare('INSERT OR IGNORE INTO enrollment_settings VALUES (1, ?)').run(defaultEnrollmentYear);
    this.splitExistingEnrollments();
    if (!this.db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").get()) {
      const admin = validate(account, {
        name: 'Administrador', email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD, role: 'admin', active: true,
      });
      this.db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, 1, ?)').run(randomUUID(), admin.name, admin.email, admin.role, hashPassword(admin.password));
    }
  }
  private splitExistingEnrollments() {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare(
        "SELECT * FROM enrollments WHERE json_array_length(application, '$.students') > 1",
      ).all();
      const update = this.db.prepare('UPDATE enrollments SET application = ? WHERE id = ?');
      const insert = this.db.prepare('INSERT INTO enrollments VALUES (?, ?, ?, ?, ?)');
      for (const row of existing) {
        const id = String(row.id);
        const input: Application = JSON.parse(String(row.application));
        input.students.forEach((person, index) => {
          const data = JSON.stringify({...input, students: [person], submissionId: id});
          if (index === 0) update.run(data, id);
          else insert.run(randomUUID(), row.submitted_at, row.enrollment_date, row.status, data);
        });
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  getEnrollmentYear() {
    return Number(this.db.prepare('SELECT year FROM enrollment_settings WHERE id = 1').get()?.year);
  }
  setEnrollmentYear(year: number) {
    this.db.prepare('UPDATE enrollment_settings SET year = ? WHERE id = 1').run(year);
  }
  saveApplication(input: Application) {
    const id = randomUUID();
    const submittedAt = new Date().toISOString();
    const insert = this.db.prepare("INSERT INTO enrollments VALUES (?, ?, '', 'Pendiente', ?)");
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (input.year !== this.getEnrollmentYear()) {
        throw new ConflictException('El año de matrícula cambió. Revisa el año actualizado y vuelve a enviar.');
      }
      input.students.forEach((person, index) => insert.run(index === 0 ? id : randomUUID(), submittedAt,
        JSON.stringify({...input, students: [person], submissionId: id})));
      this.db.exec('COMMIT');
      return id;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  session(req: Request, res?: Response) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)enrollment_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!token) return;
    if (res) {
      this.db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenHash(token));
      res.clearCookie('enrollment_session', cookie);
      return;
    }
    const row = this.db.prepare('SELECT u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = ? AND s.expires > ? AND u.active = 1')
      .get(tokenHash(token), Date.now()) as AccountRow | undefined;
    return row && publicUser(row);
  }
  require(req: Request, role?: Role) {
    const user = this.session(req);
    if (!user) throw new UnauthorizedException('Inicia sesión para continuar.');
    if (role && user.role !== role) throw new ForbiddenException('Se requiere una cuenta de administrador.');
    return user;
  }
  getEnrollment(id: string): Enrollment {
    const row = this.db.prepare('SELECT * FROM enrollments WHERE id = ?').get(id);
    if (!row) throw new NotFoundException('Solicitud no encontrada.');
    return {submissionId: id, ...JSON.parse(String(row.application)), id, submittedAt: row.submitted_at, enrollmentDate: row.enrollment_date, status: row.status};
  }
}

@Controller('api')
class Api {
  private readonly loginAttempts = new Map<string, {count: number; until: number}>();
  private readonly certificateAttempts = new Map<string, {count: number; until: number}>();

  @Post('certificates')
  @HttpCode(200)
  certificates(@Body() body: unknown, @Req() req: Request, @Res() res: Response) {
    if (process.env.ENABLE_RUT_CERTIFICATES !== 'true') {
      throw new ForbiddenException('La escuela aún no ha habilitado la descarga de certificados.');
    }
    const now = Date.now();
    const key = req.ip || 'unknown';
    for (const [ip, entry] of this.certificateAttempts) if (entry.until <= now) this.certificateAttempts.delete(ip);
    const attempt = this.certificateAttempts.get(key) ?? {count: 0, until: now + 300_000};
    if (++attempt.count > 40) throw new ForbiddenException('Espera cinco minutos y vuelve a intentar.');
    this.certificateAttempts.set(key, attempt);
    const input = validate(z.object({
      rut: z.string().max(16), pin: z.string().max(6),
      id: z.string().uuid().optional(), reason: z.enum(certificateReasons).default('Fines generales'),
    }), body);
    const rut = rutCharacters(input.rut);
    const denied = new UnauthorizedException('Revisa el RUT y la clave. Si están correctos, consulta tu matrícula con la escuela.');
    if (!validRut(rut) || !/^\d{6}$/.test(input.pin) || rut.slice(-7, -1) !== input.pin) throw denied;
    const year = this.store.getEnrollmentYear();
    const rows = this.store.db.prepare(`
      SELECT id, json_extract(application, '$.students[0]') AS student
      FROM enrollments WHERE status = 'Matriculada' AND json_extract(application, '$.year') = ?
      AND upper(replace(replace(json_extract(application, '$.primaryGuardian.rut'), '.', ''), '-', '')) = ?
    `).all(year, rut);
    if (!rows.length) throw denied;
    if (!input.id) {
      res.json(rows.map(row => {
        const {name, grade} = JSON.parse(String(row.student));
        return {id: row.id, name, grade, year};
      }));
      return;
    }
    const row = rows.find(entry => entry.id === input.id);
    if (!row) throw denied;
    const counter = this.store.db.prepare(
      'UPDATE certificate_counter SET last_folio = last_folio + 1 WHERE id = 1 RETURNING last_folio',
    ).get()!;
    const folio = String(counter.last_folio).padStart(6, '0');
    const document = makeCertificate(JSON.parse(String(row.student)), year, input.reason, folio);
    res.type('application/pdf').attachment('certificado-' + folio + '.pdf');
    document.on('error', () => res.destroy());
    document.pipe(res);
    document.end();
  }

  constructor(private readonly store: Store) {}
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Req() req: Request, @Res({passthrough: true}) res: Response) {
    const input = validate(account.pick({email: true}).extend({password: z.string().max(128)}), body);
    const now = Date.now();
    for (const [key, entry] of this.loginAttempts) if (entry.until <= now) this.loginAttempts.delete(key);
    const key = req.ip || 'unknown';
    const attempt = this.loginAttempts.get(key) || {count: 0, until: now + 300_000};
    if (attempt.count >= 10) throw new UnauthorizedException('Demasiados intentos. Vuelve a intentar en cinco minutos.');
    const row = this.store.db.prepare('SELECT * FROM users WHERE email = ?').get(input.email) as AccountRow | undefined;
    const expected = row?.password || this.store.dummy;
    const candidate = hashPassword(input.password, expected.split(':')[0]);
    if (!timingSafeEqual(Buffer.from(candidate), Buffer.from(expected)) || !row?.active) {
      attempt.count++;
      this.loginAttempts.set(key, attempt);
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }
    this.loginAttempts.delete(key);
    this.store.session(req, res);
    this.store.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
    const token = randomBytes(32).toString('hex');
    const maxAge = 8 * 60 * 60 * 1000;
    this.store.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(tokenHash(token), row.id, now + maxAge);
    res.cookie('enrollment_session', token, {...cookie, maxAge});
    return publicUser(row);
  }
  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: Request, @Res({passthrough: true}) res: Response) { this.store.session(req, res); }
  @Get('me')
  me(@Req() req: Request) { return this.store.require(req); }

  @Get('settings/enrollment-year')
  getEnrollmentYear() { return {year: this.store.getEnrollmentYear()}; }

  @Patch('settings/enrollment-year')
  setEnrollmentYear(@Req() req: Request, @Body() body: unknown) {
    this.store.require(req, 'admin');
    const {year} = validate(z.object({year: enrollmentYear}), body);
    this.store.setEnrollmentYear(year);
    return {year};
  }

  @Post('enrollments')
  submit(@Body() body: unknown) {
    const input: Application = validate(application, body);
    return {id: this.store.saveApplication(input)};
  }
  @Get('enrollments')
  list(@Req() req: Request) {
    this.store.require(req);
    return this.store.db.prepare('SELECT id FROM enrollments ORDER BY submitted_at DESC').all().map(row => {
      const item = this.store.getEnrollment(String(row.id));
      return {id: item.id, year: item.year, submittedAt: item.submittedAt, status: item.status,
        caregiver: item.caregiver.name, student: {name: item.students[0].name, rut: item.students[0].rut, grade: item.students[0].grade}};
    });
  }
  @Get('enrollments/:id')
  detail(@Req() req: Request, @Param('id') id: string) {
    this.store.require(req);
    return this.store.getEnrollment(id);
  }
  @Patch('enrollments/:id')
  review(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    this.store.require(req);
    this.store.getEnrollment(id);
    const input = validate(z.object({status: z.enum(statuses), enrollmentDate: z.union([date, z.literal('')])}).refine(
      value => value.status !== 'Matriculada' || Boolean(value.enrollmentDate), {path: ['enrollmentDate']}), body);
    this.store.db.prepare('UPDATE enrollments SET status = ?, enrollment_date = ? WHERE id = ?').run(input.status, input.enrollmentDate, id);
    return this.store.getEnrollment(id);
  }
  @Patch('enrollments/:id/details')
  editEnrollment(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    this.store.require(req);
    const patch = validate(enrollmentChanges, body);
    const db = this.store.db;
    db.exec('BEGIN IMMEDIATE');
    try {
      const {id: recordId, status, submittedAt, enrollmentDate, ...application} = this.store.getEnrollment(id);
      const updated = {
        ...application,
        year: patch.year ?? application.year,
        caregiver: applyFieldChanges(application.caregiver, patch.caregiver, caregiver),
        housing: applyFieldChanges(application.housing, patch.housing, housing),
        benefits: applyFieldChanges(application.benefits, patch.benefits, benefits),
        meal: applyFieldChanges(application.meal, patch.meal, meal),
        students: [applyFieldChanges(application.students[0], patch.student, [...student, ...health])],
        primaryGuardian: patch.primaryGuardian ? applyFieldChanges(application.primaryGuardian ?? {}, patch.primaryGuardian, guardian) : application.primaryGuardian,
        alternateGuardian: patch.alternateGuardian ? applyFieldChanges(application.alternateGuardian ?? {}, patch.alternateGuardian, guardian) : application.alternateGuardian,
        family: [...application.family],
      };
      for (const role of ['Padre', 'Madre'] as const) {
        const parentPatch = patch.family?.[role];
        if (!parentPatch) continue;
        const index = updated.family.findIndex(person => person.role === role);
        const parent = applyFieldChanges(updated.family[index] ?? {role}, parentPatch, family.filter(field => field.key !== 'role'));
        if (!parent.name) throw new BadRequestException('Completa el nombre en la ficha de ' + role.toLowerCase() + '.');
        if (index === -1) updated.family.push(parent);
        else updated.family[index] = parent;
      }
      db.prepare('UPDATE enrollments SET application = ? WHERE id = ?').run(JSON.stringify(updated), recordId);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return this.store.getEnrollment(id);
  }
  @Delete('enrollments/:id')
  @HttpCode(204)
  deleteEnrollment(@Req() req: Request, @Param('id') id: string) {
    this.store.require(req);
    const result = this.store.db.prepare('DELETE FROM enrollments WHERE id = ?').run(id);
    if (result.changes === 0) throw new NotFoundException('Solicitud no encontrada.');
  }
  @Post('enrollments/pdf')
  @HttpCode(200)
  printSelection(@Req() req: Request, @Body() body: unknown, @Res() res: Response) {
    this.store.require(req);
    const {ids, year, grade, status} = validate(z.object({
      ids: z.array(z.string().uuid()).min(1).refine(values => new Set(values).size === values.length),
      year: z.number().int(), grade: z.string().min(1), status: z.enum(statuses).optional(),
    }), body);
    const records = ids.map(id => this.store.getEnrollment(id));
    if (records.some(item => item.year !== year || item.students[0].grade !== grade ||
      (status && item.status !== status))) {
      throw new ConflictException('Las solicitudes cambiaron. Actualiza el listado antes de imprimir.');
    }
    records.sort((a, b) => a.students[0].name.localeCompare(b.students[0].name, 'es-CL'));
    this.sendPdf(res, records, 'matriculas-' + year);
  }
  @Get('enrollments/:id/pdf')
  pdf(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    this.store.require(req);
    this.sendPdf(res, [this.store.getEnrollment(id)], 'matricula-' + id);
  }
  private sendPdf(res: Response, records: Enrollment[], filename: string) {
    const document = makePdf(records);
    res.type('application/pdf').attachment(filename + '.pdf');
    document.on('error', () => res.destroy());
    document.pipe(res);
    document.end();
  }
  @Get('users')
  users(@Req() req: Request) {
    this.store.require(req, 'admin');
    return (this.store.db.prepare('SELECT * FROM users ORDER BY name').all() as unknown as AccountRow[]).map(publicUser);
  }
  @Post('users')
  createUser(@Req() req: Request, @Body() body: unknown) {
    this.store.require(req, 'admin');
    const input = validate(account, body);
    const id = randomUUID();
    if (this.store.db.prepare('SELECT id FROM users WHERE email = ?').get(input.email)) throw new ConflictException('El correo ya está registrado.');
    this.store.db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)').run(id, input.name, input.email, input.role, Number(input.active), hashPassword(input.password));
    return {id};
  }
  @Patch('users/:id')
  updateUser(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = this.store.require(req, 'admin');
    const current = this.store.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as AccountRow | undefined;
    if (!current) throw new NotFoundException('Usuario no encontrado.');
    const input = validate(account.extend({password: z.union([account.shape.password, z.literal('')]).optional()}), body);
    if (actor.id === id && (!input.active || input.role !== 'admin')) throw new BadRequestException('Tu cuenta debe conservar el acceso de administrador.');
    if (this.store.db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(input.email, id)) throw new ConflictException('El correo ya está registrado.');
    const password = input.password ? hashPassword(input.password) : current.password;
    const db = this.store.db;
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET name = ?, email = ?, role = ?, active = ?, password = ? WHERE id = ?').run(input.name, input.email, input.role, Number(input.active), password, id);
      if (!input.active || input.password || input.role !== current.role || input.email !== current.email) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return {id};
  }
}

@Module({controllers: [Api], providers: [Store]})
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.use('/api', (req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    if (['POST', 'PATCH', 'DELETE'].includes(req.method) && (req.get('sec-fetch-site') === 'cross-site' || !req.is('application/json'))) {
      res.status(403).json({message: 'La solicitud debe usar JSON desde el mismo sitio.'});
      return;
    }
    next();
  });
  const web = resolve('dist/web/browser');
  if (existsSync(web)) {
    app.useStaticAssets(web);
    const express = app.getHttpAdapter().getInstance();
    express.get(/^\/(?!api(?:\/|$)).+$/, (_req: Request, res: Response) => res.sendFile(resolve(web, 'index.html')));
  }
  await app.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
}
void bootstrap();
