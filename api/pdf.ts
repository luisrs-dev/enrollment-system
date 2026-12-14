import PdfPrinter from 'pdfmake';
import {Content, TableCell} from 'pdfmake/interfaces';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {Enrollment, Values, mealCommitments, mealUseCommitment, recordsNotice, photoConsentText} from '../shared/enrollment';

const fonts: Record<string, string> = require('pdfmake/build/vfs_fonts');
const font = (file: string) => Buffer.from(fonts[file], 'base64');
const printer = new PdfPrinter({Roboto: {
  normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'),
  italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf'),
}});

const logo = join(__dirname, '../../web/browser/escuela-logo.jpeg');
const teal = '#006961', muted = '#486176', ink = '#142F46';
const display = (value?: string) => value?.replace(/\s+/g, ' ').trim() || 'Sin registro';
const date = (value?: string) => value?.split('-').reverse().join('-');
const answer = (value?: boolean) => value == null ? 'Sin registro' : value ? 'Sí' : 'No';
const pair = (first?: string, second?: string) => [display(first), display(second)].join('  ·  ');
const detail = (flag?: string, value?: string) => [flag, value].filter(Boolean).join(', ');
const text = (value: string, fontSize = 9, bold = false, color = ink) => ({text: value, fontSize, bold, color});

function row(fields: Record<string, string | undefined>): Content {
  return {
    columns: Object.entries(fields).map(([label, value]) => ({
      stack: [text(label, 8, false, muted), text(display(value), 9.3, true)],
    })),
    columnGap: 7, margin: [6, 5, 6, 0],
  };
}

function table(widths: (number | '*')[], rows: string[][], heading = false): Content {
  const body: TableCell[][] = rows.map((cells, i) => cells.map(value => ({
    ...text(display(value), heading ? 10 : i ? 9 : 8.3, heading || !i, heading ? teal : i ? ink : muted),
    fillColor: heading ? '#D9EFEA' : i % 2 ? '#FFFFFF' : '#F1F5F8',
  })));
  return {
    margin: [0, heading ? 9 : 2, 0, 0],
    table: {widths, body, headerRows: heading ? 0 : 1, dontBreakRows: true},
    layout: {
      hLineWidth: () => 0, vLineWidth: () => 0,
      paddingLeft: () => 6, paddingRight: () => 4, paddingTop: () => 3, paddingBottom: () => 3,
    },
  };
}

function section(title: string, ...rows: Content[]): Content {
  return {stack: [table(['*'], [[title]], true), ...rows], unbreakable: true};
}

function note(label: string, value: string): Content {
  return {
    columns: [{width: 86, ...text(label, 8.5, true, teal)}, text(display(value))],
    margin: [6, 5, 5, 0],
  };
}

function familyTable(parents: Values[]): Content {
  const line = (label: string, read: (person: Values) => string) => [label, ...parents.map(read)];
  return table([108, ...parents.map(() => '*' as const)], [
    ['Datos', ...parents.map(p => p.role)],
    line('Nombre y RUT', p => pair(p.name, p.rut)),
    line('Nacimiento y estado civil', p => pair(date(p.birth), p.civil)),
    line('Escolaridad y ocupación', p => pair(p.schooling, p.occupation)),
    line('Teléfono', p => p.phone),
    line('Dirección', p => p.address),
  ]);
}

function studentSheet(record: Enrollment, p: Values): Content[] {
  const {caregiver, housing: h, benefits: b, family} = record;
  const primary = record.primaryGuardian ?? family.find(person => person.role === 'Apoderado');
  const alternate = record.alternateGuardian ?? family.find(person => person.role === 'Apoderado suplente');
  const contact = (role: string, person: Values = {}) => [role, person.name, person.rut, person.phone];
  const parents = ['Madre', 'Padre'].map(role => family.find(person => person.role === role) ?? {role});
  const legacy = family.filter(person => !['Madre', 'Padre'].includes(person.role));
  const meal = record.meal.meal;
  const submitted = new Date(record.submittedAt).toLocaleDateString('es-CL', {timeZone: 'America/Santiago'});
  return [
    {columns: [
      ...(existsSync(logo) ? [{image: logo, width: 43}] : []),
      {stack: [
        text('Ficha de matrícula ' + record.year, 19, true),
        text(`Envío  ${submitted}   /   Matrícula  ${date(record.enrollmentDate) || '—'}   /   ${record.status}`, 8.5, false, muted),
      ], margin: [10, 2, 0, 0]},
      {width: 170, alignment: 'right', stack: [
        text('FOLIO DE SOLICITUD', 8, true, teal),
        text(record.submissionId || record.id, 8),
      ], margin: [0, 6, 0, 0]},
    ]},
    section('01    Estudiante',
      row({'Nombre completo': p.name, RUT: p.rut, 'Fecha de nacimiento': date(p.birth), Curso: p.grade}),
      row({Nacionalidad: p.nationality, 'Pueblo originario': detail(p.indigenous, p.people), 'Vive con': p.livesWith, Religión: p.religion}),
      row({'Integración escolar (PIE)': p.pie, 'Apoyo psicopedagógico': detail(p.hasSupport, p.support)})),
    section('02    Estado de salud',
      row({'Estado nutricional': p.nutrition, 'Problemas al oído': p.hearing, 'Problemas visuales': p.vision, 'Alteraciones óseas': p.bones}),
      row({'Enfermedades o tratamientos': detail(p.hasMedical, p.medical), Alergias: detail(p.hasAllergies, p.allergies)})),
    section('03    Cuidado y apoderados',
      table([100, '*', 86, 95], [
        ['Responsabilidad', 'Nombre completo', 'RUT', 'Teléfono'],
        contact('Persona cuidadora', caregiver), contact('Apoderado titular', primary), contact('Apoderado suplente', alternate),
      ]),
      note('Dirección de cuidado', caregiver.address)),
    section('04    Antecedentes familiares', familyTable(parents)),
    ...(legacy.length ? [section('Antecedentes familiares adicionales', familyTable(legacy))] : []),
    section('05    Vivienda y protección',
      row({Tenencia: h.tenure, Material: h.material, Dormitorios: h.rooms, Camas: h.beds}),
      row({Electricidad: h.power, Agua: h.water, 'Eliminación de excretas': h.sewage, 'Transporte escolar': h.transport}),
      row({'Orden de alejamiento': b.restraining, '¿De quién?': b.against || (b.restraining === 'No' ? 'No aplica' : ''),
        'Programa de protección': b.protection || b.sename})),
    section('06    Autorizaciones y compromisos',
      note('Fotografías  ·  ' + display(p.photoConsent), photoConsentText),
      note('Alimentación  ·  ' + display(meal), meal === 'Sí' ? mealCommitments[0] : meal === 'No' ? mealCommitments[1] : 'Sin registro'),
      ...(meal === 'Sí' || record.mealUseAccepted ? [note('Uso del PAE  ·  ' + answer(record.mealUseAccepted), mealUseCommitment)] : []),
      note('Documentos  ·  ' + answer(record.acknowledged), recordsNotice + ' PEI, reglamento de convivencia y reglamento de evaluación.'),
      {columns: ['Nombre y firma del responsable de matrícula', 'Firma del apoderado'].map(label => ({
        stack: [
          {canvas: [{type: 'line' as const, x1: 0, x2: 235, y1: 0, y2: 0, lineColor: muted, lineWidth: 0.6}]},
          {...text(label, 8.5, true), alignment: 'center' as const, marginTop: 5},
        ],
      })), columnGap: 30, margin: [15, 49, 15, 0]}),
  ];
}

export function makePdf(records: Enrollment[]) {
  const content: Content[] = [];
  for (const record of records) {
    for (const person of record.students) {
      content.push({
        stack: studentSheet(record, person), pageBreak: content.length ? 'before' : undefined,
      });
    }
  }
  return printer.createPdfKitDocument({
    pageSize: 'A4', pageMargins: [29, 22, 29, 22],
    defaultStyle: {font: 'Roboto', lineHeight: 1.08}, content,
  });
}
