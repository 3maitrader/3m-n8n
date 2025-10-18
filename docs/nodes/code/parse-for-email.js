// Node: Parse for Email
// Type: n8n-nodes-base.code

// Get AI output - handle array format
const outputArray = $('AI Agent').first().json.output;

let output = '';
if (Array.isArray(outputArray)) {
  const textBlock = outputArray.find(block => block.type === 'text');
  output = textBlock ? textBlock.text : '';
} else {
  output = outputArray;
}

// ===== UNIVERSAL CLEANING =====
const cleanText = (text) => {
  if (!text) return 'N/A';
  return text
    .replace(/\*\*/g, '')           
    .replace(/\*/g, '')             
    .replace(/_{2,}/g, '')          
    .replace(/##\s*/g, '')          // Remove markdown headers
    .replace(/^[-•*]\s*/gm, '')     // Remove bullet markers (don't normalize yet)
    .replace(/\s+/g, ' ')           
    .trim();
};

// ===== SECTION EXTRACTION - HANDLES ALL FORMATS =====
const extractSection = (text, sectionNum) => {
  // Try to find section boundaries (look for next section or end markers)
  const nextMarkers = [
    `${sectionNum + 1}.`,
    '---',
    'FINAL PATH',
    'PRICE PATH',
    'BASE DIRECTION',
    'REVERSAL ZONES',
    'FINAL VERDICT'
  ];
  
  // Build regex to find section start (handles ##, **, or plain format)
  const sectionPatterns = [
    new RegExp(`##\\s*${sectionNum}\\.\\s*(.+?)\\n([\\s\\S]*?)(?=${nextMarkers.map(m => `\\n##\\s*${m}|\\n\\*\\*${m}|\\n${m}`).join('|')}|$)`, 'i'),
    new RegExp(`\\*\\*${sectionNum}\\.\\s*(.+?)\\*\\*\\n([\\s\\S]*?)(?=${nextMarkers.map(m => `\\n##\\s*${m}|\\n\\*\\*${m}|\\n${m}`).join('|')}|$)`, 'i'),
    new RegExp(`${sectionNum}\\.\\s*\\*\\*(.+?)\\*\\*\\n([\\s\\S]*?)(?=${nextMarkers.map(m => `\\n##\\s*${m}|\\n\\*\\*${m}|\\n${m}`).join('|')}|$)`, 'i'),
    new RegExp(`${sectionNum}\\.\\s*(.+?)\\n([\\s\\S]*?)(?=${nextMarkers.map(m => `\\n##\\s*${m}|\\n\\*\\*${m}|\\n${m}`).join('|')}|$)`, 'i')
  ];
  
  for (const pattern of sectionPatterns) {
    const match = text.match(pattern);
    if (match) {
      return { 
        title: cleanText(match[1]), 
        content: match[2].trim() 
      };
    }
  }
  
  return null;
};

// ===== DIRECTION EXTRACTION - BULLETPROOF =====
const findDirection = (text) => {
  // Try multiple patterns
  const patterns = [
    /\*\*7\.\s*BASE\s+DIRECTION:\s*(UP|DOWN)\*\*/i,
    /##\s*7\.\s*\*\*BASE\s+DIRECTION:\s*(UP|DOWN)\*\*/i,
    /7\.\s*BASE\s+DIRECTION:\s*(UP|DOWN)/i,
    /BASE\s+DIRECTION[:\s]+(UP|DOWN)/i,
    /\*\*BASE\s+DIRECTION:\s*(UP|DOWN)\*\*/i,
    /DIRECTION[:\s]+(UP|DOWN)/i
  ];
  
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1].toUpperCase();
  }
  
  // Fallback: search near section 7
  const section7Area = text.match(/7\.[\s\S]{0,400}/i);
  if (section7Area) {
    const dir = section7Area[0].match(/\b(UP|DOWN)\b/i);
    if (dir) return dir[1].toUpperCase();
  }
  
  return 'UNKNOWN';
};

// ===== FINAL PATH EXTRACTION - MEGA BULLETPROOF =====
const extractFinalPath = (text) => {
  // Strategy 1: Look for explicit markers
  const pathMarkers = [
    /\*\*FINAL PATH PREDICTION:\*\*[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /FINAL PATH PREDICTION:[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /##\s*FINAL PATH PREDICTION[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /\*\*FINAL PATH:\*\*[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /FINAL PATH:[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /\*\*PRICE PATH:\*\*[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /PRICE PATH:[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i,
    /\*\*Price Path\*\*:[\s\n]+([\s\S]+?)(?=\n\n|Rationale:|$)/i
  ];
  
  for (const marker of pathMarkers) {
    const match = text.match(marker);
    if (match) {
      const cleaned = match[1]
        .replace(/^---+\s*/gm, '')
        .replace(/\n\*\*Risk.*$/i, '')
        .replace(/\n\*\*Rationale.*$/i, '')
        .trim();
      if (cleaned) return cleanText(cleaned);
    }
  }
  
  // Strategy 2: Look in section 8 for price path
  const section8 = text.match(/8\.[\s\S]*?(?=\n\n---|\n\n\*\*|$)/i);
  if (section8) {
    const pathInSection8 = section8[0].match(/\*\*?(UP|DOWN):.*?→.*?(?=\n\n|\*\*|$)/i);
    if (pathInSection8) return cleanText(pathInSection8[0]);
  }
  
  // Strategy 3: Find any UP/DOWN with arrows after section 7
  const afterSection7 = text.split(/7\./i)[1] || text;
  const arrowPattern = afterSection7.match(/(UP|DOWN)[:\s]+[^→\n]*→[^→\n]+(?:→[^\n]*)?/i);
  if (arrowPattern) return cleanText(arrowPattern[0]);
  
  // Strategy 4: Look for "Path:" or "path scenario"
  const pathScenario = text.match(/path\s+scenario:[\s\n]+([^\n]+(?:\n(?!##|\*\*)[^\n]+)*)/i);
  if (pathScenario) return cleanText(pathScenario[1]);
  
  return 'N/A';
};

// ===== SUPPORT/RESISTANCE EXTRACTION - ENHANCED =====
const extractLevels = (content, type) => {
  if (!content) return 'N/A';
  
  // Try multiple patterns
  const patterns = [
    // Pattern 1: "- **Type:** levels"
    new RegExp(`-\\s*\\*\\*${type}\\*\\*:?\\s*([^\\n]+)`, 'i'),
    // Pattern 2: "**Type:** levels" or "Type: levels"
    new RegExp(`\\*\\*${type}\\*\\*:?\\s*([^\\n]+)`, 'i'),
    new RegExp(`${type}:\\s*([^\\n]+)`, 'i'),
    // Pattern 3: "- Type: levels"
    new RegExp(`-\\s*${type}:?\\s*([^\\n]+)`, 'i')
  ];
  
  for (const pattern of patterns) {
    const match = content.match(pattern);
    if (match) {
      // Clean and return
      let result = match[1].trim();
      // Remove any trailing pipe separators or extra text
      result = result.split('|')[0].trim();
      return cleanText(result);
    }
  }
  
  // Fallback: find type keyword and grab next content
  if (content.toLowerCase().includes(type.toLowerCase())) {
    const lines = content.split('\n').map(l => l.trim()).filter(l => l);
    const idx = lines.findIndex(l => 
      l.toLowerCase().startsWith('- ' + type.toLowerCase()) ||
      l.toLowerCase().startsWith(type.toLowerCase())
    );
    
    if (idx >= 0) {
      // Extract from same line after colon
      const sameLine = lines[idx].match(/:\s*(.+)/);
      if (sameLine) return cleanText(sameLine[1].split('|')[0]);
      
      // Or grab next line
      if (lines[idx + 1]) return cleanText(lines[idx + 1].split('|')[0]);
    }
  }
  
  return 'N/A';
};

// ===== FORMAT CONTENT FOR HTML - CLEANED =====
const formatContent = (text) => {
  if (!text) return 'N/A';
  
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => {
      // Remove markdown
      let cleaned = line
        .replace(/\*\*/g, '')
        .replace(/\*/g, '')
        .replace(/##\s*/g, '');
      
      // Add bullet if line starts with dash
      if (cleaned.startsWith('- ')) {
        cleaned = '• ' + cleaned.substring(2);
      } else if (!cleaned.startsWith('•')) {
        // Add bullet if not already present and not a header-like line
        if (!cleaned.match(/^[A-Z\s]+:/)) {
          cleaned = '• ' + cleaned;
        }
      }
      
      return cleaned.trim();
    })
    .filter(line => line !== '•' && line.length > 1)
    .join('<br>');
};

// ===== EXTRACT ALL DATA =====
const direction = findDirection(output);
const directionColor = direction === 'UP' ? '#10b981' : direction === 'DOWN' ? '#ef4444' : '#6b7280';

const section1 = extractSection(output, 1);
const section2 = extractSection(output, 2);
const section3 = extractSection(output, 3);
const section4 = extractSection(output, 4);
const section5 = extractSection(output, 5);
const section6 = extractSection(output, 6);
const section8 = extractSection(output, 8);

const supportLevels = section1 ? extractLevels(section1.content, 'support') : 'N/A';
const resistanceLevels = section1 ? extractLevels(section1.content, 'resistance') : 'N/A';

const finalPath = extractFinalPath(output);

// ===== BUILD HTML =====
const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>BTCUSDT Analysis</title>
</head>
<body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f5f5f5;">
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #f5f5f5;">
        <tr>
            <td style="padding: 20px 0;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                    
                    <tr>
                        <td style="padding: 30px 30px 20px 30px; text-align: center; border-bottom: 3px solid ${directionColor};">
                            <h1 style="margin: 0; font-size: 24px; color: #1f2937; font-weight: 600;">BTCUSDT Market Analysis</h1>
                            <p style="margin: 10px 0 0 0; font-size: 14px; color: #6b7280;">4-Hour Timeframe</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px;">
                            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: ${directionColor}; border-radius: 6px;">
                                <tr>
                                    <td style="padding: 20px; text-align: center;">
                                        <p style="margin: 0; font-size: 14px; color: #ffffff; font-weight: 500; text-transform: uppercase; letter-spacing: 1px;">Base Direction</p>
                                        <h2 style="margin: 10px 0 0 0; font-size: 36px; color: #ffffff; font-weight: 700;">${direction}</h2>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 15px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">1. Key Liquidity Levels</h3>
                            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border: 1px solid #e5e7eb; border-radius: 4px;">
                                <tr style="background-color: #f9fafb;">
                                    <th style="padding: 12px; text-align: left; font-size: 13px; color: #6b7280; font-weight: 600; border-bottom: 1px solid #e5e7eb;">Type</th>
                                    <th style="padding: 12px; text-align: left; font-size: 13px; color: #6b7280; font-weight: 600; border-bottom: 1px solid #e5e7eb;">Levels</th>
                                </tr>
                                <tr>
                                    <td style="padding: 12px; font-size: 14px; color: #10b981; font-weight: 500; border-bottom: 1px solid #e5e7eb;">Support</td>
                                    <td style="padding: 12px; font-size: 14px; color: #1f2937; border-bottom: 1px solid #e5e7eb;">${supportLevels}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px; font-size: 14px; color: #ef4444; font-weight: 500;">Resistance</td>
                                    <td style="padding: 12px; font-size: 14px; color: #1f2937;">${resistanceLevels}</td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">2. Liquidity Flow Changes</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section2 ? formatContent(section2.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">3. Net Positions Analysis</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section3 ? formatContent(section3.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">4. Market Sentiment</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section4 ? formatContent(section4.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">5. Breakout/Reversal Potential</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section5 ? formatContent(section5.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">6. Next Price Target</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section6 ? formatContent(section6.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 10px 30px;">
                            <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">8. Reversal Zones</h3>
                            <p style="margin: 0; font-size: 14px; color: #4b5563; line-height: 1.6;">${section8 ? formatContent(section8.content) : 'N/A'}</p>
                        </td>
                    </tr>

                    <tr>
                        <td style="padding: 20px 30px 30px 30px;">
                            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #f0fdf4; border-left: 4px solid ${directionColor}; border-radius: 4px;">
                                <tr>
                                    <td style="padding: 20px;">
                                        <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #1f2937; font-weight: 600;">Final Path Prediction</h3>
                                        <p style="margin: 0; font-size: 16px; color: #1f2937; font-weight: 500; line-height: 1.6;">${finalPath}</p>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>

                </table>
            </td>
        </tr>
    </table>
</body>
</html>
`;

return [{ json: { html } }];