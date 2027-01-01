import { calculateKundaliMatch } from '../../server/lib/kundali-matching.js';
import { parseLocalBirthDateTime } from '../../shared/kundali-matching.js';

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  let groomBirthDateTime;
  let brideBirthDateTime;
  try {
    groomBirthDateTime = parseLocalBirthDateTime(req.body?.groom);
    brideBirthDateTime = parseLocalBirthDateTime(req.body?.bride);
  } catch (error) {
    return res.status(400).json({
      error: error instanceof Error ? error.message : 'Enter valid birth details.',
    });
  }

  try {
    return res.status(200).json(
      calculateKundaliMatch(groomBirthDateTime, brideBirthDateTime),
    );
  } catch (error) {
    console.error('Kundali Ashtakoota calculation failed:', error);
    return res.status(500).json({
      error: 'Could not calculate the Guna Milan score. Please verify the birth details and try again.',
    });
  }
}
