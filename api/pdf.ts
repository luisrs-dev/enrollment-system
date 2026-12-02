import PdfPrinter from 'pdfmake';
import {Content, TableCell} from 'pdfmake/interfaces';
import {Enrollment, mealCommitments, parentRoles, recordsNotice, Values} from '../shared/enrollment';

const fonts: Record<string, string> = require('pdfmake/build/vfs_fonts');
const font = (file: string) => Buffer.from(fonts[file], 'base64');
const printer = new PdfPrinter({Roboto: {
  normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'),
  italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf'),
}});
const green = '#779D34';
const date = (value: string) => value ? value.split('-').reverse().join('-') : '';
const mark = (actual: string, expected: string) => actual === expected ? 'X' : '';
const section = (text: string): Content => ({text, bold: true, color: green, margin: [0, 10, 0, 3]});
const table = (labels: string[], widths: (number | '*')[], rows: TableCell[][]): Content => ({
  fontSize: 8,
  table: {
    headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths,
    body: [labels.map(text => ({text, bold: true, fontSize: 7.4})), ...rows],
  },
  layout: {
    hLineWidth: () => 0.55, vLineWidth: () => 0.55,
    paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 4, paddingBottom: () => 4,
  },
});
const select = (values: Values, keys: string[]) => keys.map(key => values[key] || '');
const blank = (count: number) => Array<string>(count).fill(' ');
const fillRows = (rows: TableCell[][], columns: number, minimum: number) =>
  [...rows, ...Array.from({length: Math.max(0, minimum - rows.length)}, () => blank(columns))];

export function makePdf(record: Enrollment) {
  const {caregiver, housing, benefits, students} = record;
  const familyRows = [...parentRoles, ...['Apoderado', 'Apoderado suplente'].filter(
    role => record.family.some(person => person.role === role),
  )].flatMap(role => {
    const matches = record.family.filter(person => person.role === role);
    return (matches.length ? matches : [{}]).map(person => [
      {text: [{text: role.toUpperCase() + ': ', bold: true}, person.name || '']},
      person.rut || '', date(person.birth), ...select(person, ['schooling', 'occupation', 'civil', 'phone', 'address', 'income']),
    ]);
  });
  const content: Content[] = [
    {text: 'PLANILLA DE MATRÍCULA ' + record.year, alignment: 'center', bold: true, fontSize: 14, margin: [0, 0, 0, 12]},
    {columns: [
      {width: '*', text: [{text: '1.- NOMBRE COMPLETO DE LA PERSONA QUE LO CUIDA:  ', bold: true}, caregiver.name]},
      {width: 92, text: 'RUT:  ' + caregiver.rut},
      {width: 175, text: 'DOMICILIO:  ' + caregiver.address},
      {width: 118, text: 'FONO:  ' + caregiver.phone},
    ], columnGap: 7},
    {text: 'FECHA DE MATRÍCULA:  ' + date(record.enrollmentDate), bold: true, margin: [0, 10, 0, 7]},
    {text: '2.- ANTECEDENTES DE LA FAMILIA:', bold: true, margin: [0, 0, 0, 7]},
    table(['NOMBRES Y APELLIDOS', 'RUT', 'FECHA DE NACIMIENTO', 'NIVEL DE ESCOLARIDAD', 'OCUPACIÓN', 'ESTADO CIVIL', 'TELÉFONO', 'DOMICILIO', 'I. MENS.'],
      ['*', 74, 64, 91, 88, 74, 60, 83, 54], familyRows),
    section('3.- SITUACIÓN DE VIVIENDA DE RESIDENCIA DEL ESTUDIANTE:'),
    table(['PROPIA', 'ARRENDADA', 'CEDIDA', 'LADRILLO', 'ADOBE', 'MADERA', 'Nº DORM.', 'Nº CAMAS', 'TIPO DE LUZ', 'DISTRIBUCIÓN DE AGUA', 'ELIMINACIÓN EXCRETAS', 'RECORRIDO TRANSPORTE'],
      [33, 54, 33, 45, 34, 39, 44, 45, 66, '*', '*', '*'],
      [[mark(housing.tenure, 'Propia'), mark(housing.tenure, 'Arrendada'), housing.tenure === 'Otra' ? 'Otra' : mark(housing.tenure, 'Cedida'),
        mark(housing.material, 'Ladrillo'), mark(housing.material, 'Adobe'), housing.material === 'Otro' ? 'Otro' : mark(housing.material, 'Madera'),
        ...select(housing, ['rooms', 'beds', 'power', 'water', 'sewage', 'transport'])]]),
    section('4.- ANTECEDENTES DE CADA ESTUDIANTE DEL NÚCLEO FAMILIAR MATRICULADO EN EL ESTABLECIMIENTO:'),
    {columns: [
      'Programa Chile Solidario: ' + benefits.solidario,
      'Subsidio familiar: ' + benefits.subsidy,
      'Orden de alejamiento: ' + benefits.restraining,
      '¿De quién? ' + benefits.against,
      'Programa de Sename: ' + benefits.sename,
    ], bold: true, columnGap: 8, margin: [0, 0, 0, 15]},
    table(['N.º', 'NOMBRES Y APELLIDOS', 'RUT', 'FECHA NACIMIENTO', 'CURSO', 'NACIONALIDAD', 'PUEBLO ORIGINARIO', 'ANTECEDENTES DE SALUD', 'PSICOPEDAGÓGICOS', 'EL ESTUDIANTE VIVE CON', 'RELIGIÓN'],
      [16, '*', 61, 53, 32, 62, 64, '*', 75, 63, 48],
      fillRows(students.map((person, index) => [
        String(index + 1), person.name, person.rut, date(person.birth), person.grade, person.nationality,
        [person.indigenous, person.people].filter(Boolean).join(' - '), ...select(person, ['medical', 'support', 'livesWith', 'religion']),
      ]), 11, 3)),
    {...section('PROBLEMAS DE SALUD DE CADA ESTUDIANTE DEL NÚCLEO FAMILIAR MATRICULADO EN EL ESTABLECIMIENTO:') as object, pageBreak: 'before'} as Content,
    table(['NOMBRE DEL ESTUDIANTE', 'Estado nutricional', 'Problemas al oído', 'Problemas visuales', 'Alteraciones a los huesos', 'Tipos de alergias', 'Vacunación contra el COVID-19'],
      ['*', 82, 76, 77, 89, '*', 119],
      fillRows(students.map(person => [person.name, ...select(person, ['nutrition', 'hearing', 'vision', 'bones', 'allergies', 'covid'])]), 7, 2)),
    section('PROGRAMA DE ALIMENTACIÓN ESCOLAR (Selecciona una opción marcando X):'),
    {table: {
      widths: [16, 22, '*', 120],
      dontBreakRows: true,
      body: [
        [{text: '', colSpan: 3}, '', '', {text: 'FIRMA', alignment: 'center'}],
        [mark(record.meal.meal, 'Sí'), 'SÍ', mealCommitments[0], {text: '', rowSpan: 2}],
        [mark(record.meal.meal, 'No'), 'NO', mealCommitments[1], ''],
        [{text: '', colSpan: 2}, '', {stack: [
          recordsNotice,
          {text: 'escuelafranciscourrutia.cl', link: 'http://escuelafranciscourrutia.cl/', color: '#1543A4'},
          ' - Extracto PEI\n - Extracto Reglamento interno de convivencia escolar\n - Extracto Reglamento de Evaluación',
        ], margin: [0, 0, 0, 48]}, ''],
      ],
    }, layout: {hLineWidth: () => 0.55, vLineWidth: () => 0.55}},
    {columns: ['NOMBRE Y FIRMA DEL RESPONSABLE DE LA MATRÍCULA', 'FIRMA APODERADO'], bold: true,
      alignment: 'center', margin: [0, 68, 0, 0], unbreakable: true},
  ];
  return printer.createPdfKitDocument({
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [25, 25, 25, 25],
    defaultStyle: {font: 'Roboto', fontSize: 9}, content,
  });
}
