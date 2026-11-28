export function formatFarmerGuidance(route, safeHours, lang = 'en') {
  const hrs =
    safeHours !== null && safeHours !== undefined && Number.isFinite(Number(safeHours))
      ? Math.round(Number(safeHours))
      : null;
  const hrsText = hrs !== null ? (lang === 'kn' ? `${hrs} ಗಂಟೆ` : `${hrs} hrs`) : '';

  switch (route) {
    case 'COLD_OR_LOCAL_TRIAGE':
      if (lang === 'kn') {
        return hrsText
          ? `ಆದ್ಯತೆಯ ಶೀತಲ / ಸ್ಥಳೀಯ ಮಾರಾಟ (${hrsText} ಒಳಗೆ)`
          : 'ಆದ್ಯತೆಯ ಶೀತಲ / ಸ್ಥಳೀಯ ಮಾರಾಟ';
      }
      return hrsText
        ? `Priority Cold / Local Sale within ${hrsText}`
        : 'Priority Cold / Local Sale';
    case 'POOLED_DISPATCH':
      if (lang === 'kn') {
        return hrsText
          ? `FPO ಸಂಯೋಜಿತ ರವಾನೆ (${hrsText} ವರೆಗೆ ಸುರಕ್ಷಿತ)`
          : 'FPO ಸಂಯೋಜಿತ ರವಾನೆ';
      }
      return hrsText
        ? `Pooled FPO Dispatch (Safe up to ${hrsText})`
        : 'Pooled FPO Dispatch';
    case 'LOCAL_MANDI':
      if (lang === 'kn') {
        return hrsText
          ? `ತಕ್ಷಣದ ಸ್ಥಳೀಯ ಮಂಡಿ ಮಾರಾಟ (${hrsText} ಒಳಗೆ)`
          : 'ತಕ್ಷಣದ ಸ್ಥಳೀಯ ಮಂಡಿ ಮಾರಾಟ';
      }
      return hrsText
        ? `Immediate Local Mandi Sale within ${hrsText}`
        : 'Immediate Local Mandi Sale';
    default:
      return route ? String(route).replaceAll('_', ' ') : '—';
  }
}

export function formatGradeLabel(grade) {
  if (!grade) return '—';
  return String(grade).replace('GRADE_', 'Grade ');
}
