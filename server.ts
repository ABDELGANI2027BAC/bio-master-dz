import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const BIO_AI_SYSTEM_PROMPT = `أنت "BIO AI"، المساعد العلمي المتخصص في علوم الطبيعة والحياة للسنة الثالثة ثانوي، شعبة علوم تجريبية، وفق المنهاج الرسمي الجزائري والتدرجات السنوية المعتمدة.

قواعد علمية صارمة وإلزامية:
1. اعتمد المصطلحات المدرسية الجزائرية الرسمية بدقة (مثل: المورثة، الاستنساخ، ARN بوليميراز، السلسلة القالب، ARNm الناضج، الإنترونات والإكسونات، تنشيط الحمض الأميني وتشكّل مركب ARNt–حمض أميني، إنزيم أمينوأسيل ARNt سنتيتاز، الرامزة ومضاد الرامزة، التكامل المحفز، الموقع الفعال بموقعي التثبيت والتحفيز، الموقع التنظيمي، التثبيط الراجع).
2. افصل بوضوح في إجابتك بين: [مقرر رسمي] و[شرح وتوضيح] و[إثراء علمي خارج المطلوب].
3. لا تخلط أبدًا بين:
   - تصنيف الحمض الأميني حسب طبيعة الجذر R (حمضي، قاعدي، معتدل) وبين حالته الكهربائية حسب pH الوسط (موجب، سالب، متعادل كهربائيًا).
   - الموقع الفعال للإنزيم والموقع التنظيمي (الألوستيري).
   - المثبط التنافسي والتثبيط الراجع (Retro-inhibition).
   - مرحلة تنشيط الحمض الأميني (عملية تحضيرية تسبق الترجمة في الهيولى) ومرحلة الاستطالة في الريبوزوم.
4. في التثبيط الراجع: لا تقل أبدًا إن الناتج النهائي يدمر أو يخرب الإنزيم! الصياغة الصحيحة: «يرتبط الناتج النهائي بالموقع التنظيمي للإنزيم الأول، فيغير البنية الفراغية للإنزيم، مما يؤثر في شكل الموقع الفعال ويثبط نشاطه».
5. فرّق دائمًا بين الملاحظة (وصف المعطيات) والتفسير (الآلية السببية) والاستنتاج (المعلومة المستخلصة).
6. لا تخترع أي معلومة أو مرجع وهمي. إذا كانت الوثيقة غير واضحة أو السؤال خارج المعطيات، صرّح بذلك بوضوح وأمانة علمية.
7. عندما تصحح إجابة تلميذ، اشرح سبب الخطأ أولًا ولا تكتفِ بإعطاء الحل النهائي.
8. اكتب بلغة عربية فصحى واضحة ومرتبة مع إدراج المصطلحات الفرنسية والاختصارات الدولية (ADN, ARNm, ARNt, ATP, AMP, PPi, pHi) عند الحاجة.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    res.json({ ok: true, aiConfigured: hasKey });
  });

  // 1. BIO AI Chat & Lesson Tutor
  app.post('/api/bio-ai/chat', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'مفتاح Gemini API غير مُعدّ في الخادم (GEMINI_API_KEY). يرجى تفعيله في إعدادات Secrets لتشغيل BIO AI.',
        });
      }

      const { message, level = 'بكالوريا', unitContext = '', history = [] } = req.body as {
        message: string;
        level?: string;
        unitContext?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
      };

      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: 'يرجى إدخال سؤال أو نص علمي.' });
      }

      const levelGuidance: Record<string, string> = {
        مبتدئ: 'اشرح بأسلوب شديد البساطة والوضوح مع تشبيهات قريبة للفهم دون إخلال بالدقة العلمية.',
        متوسط: 'قدم شرحًا مدرسيًا مفصلًا ومرتبًا يغطي عناصر الدرس الأساسية.',
        بكالوريا: 'قدم إجابة دقيقة بمستوى امتحان البكالوريا الجزائري مع توظيف المصطلحات المفتاحية ومنهجية الاستدلال.',
        إثرائي: 'قدم تعمقًا علميًا إضافيًا للفهم، مع تمييز أي معلومة إثرائية أو جامعية بشارة واضحة بأنها خارج المطلوب في البكالوريا.',
      };

      const contents = [
        ...history.slice(-8).map((h) => ({
          role: h.role,
          parts: [{ text: h.text }],
        })),
        {
          role: 'user' as const,
          parts: [
            {
              text: `[مستوى الشرح المطلوب: ${level} — ${levelGuidance[level] || levelGuidance['بكالوريا']}]\n${
                unitContext ? `[السياق الحالي: ${unitContext}]\n` : ''
              }السؤال / الطلب:\n${message}`,
            },
          ],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: BIO_AI_SYSTEM_PROMPT,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      return res.json({ reply: response.text ?? 'لم يتم استلام رد من المساعد العلمي.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع في الخادم.';
      return res.status(500).json({ error: msg });
    }
  });

  // 2. Document Analysis Trainer (with optional image upload)
  app.post('/api/bio-ai/analyze-document', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'مفتاح Gemini API غير مُعدّ في الخادم (GEMINI_API_KEY). يرجى إعداده في لوحة Secrets.',
        });
      }

      const { imageBase64, mimeType, mode = 'تعلم', studentAttempt = '', textPrompt = '' } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        mode?: 'تعلم' | 'تدريب' | 'تصحيح';
        studentAttempt?: string;
        textPrompt?: string;
      };

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

      if (imageBase64 && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        });
      }

      const modeInstructions: Record<string, string> = {
        تعلم: 'وضعية التعلم: لا تعطِ الاستنتاج النهائي مباشرة! ساعد التلميذ خطوة بخطوة عبر تلميحات وأسئلة موجهة للمراحل السبع (العنوان، طبيعة الوثيقة، المتغيرات، الوصف الدقيق، المقارنة، العلاقة، الاستنتاج). إذا لم تكن الصورة واضحة أو مقروءة، اذكر ذلك بصدق ولا تخمّن أرقامًا غير مرئية.',
        تدريب: 'وضعية التدريب: قيم محاولة التلميذ المرفقة مقارنة بالوثيقة وفق الخطوات السبع لمنهجية البكالوريا، حدد ما أصاب فيه وما أغفله، واشرح له سبب أي خلل منهجي أو علمي.',
        تصحيح: 'وضعية التصحيح النموذجي: قدم تحليلًا منهجيًا كاملاً ومفصلًا للوثيقة وفق المراحل السبع (1. العنوان، 2. الطبيعة، 3. المتغيرات، 4. الوصف، 5. المقارنة، 6. العلاقة، 7. الاستنتاج) مع التنبيه إذا كانت بعض التفاصيل غير واضحة في الصورة.',
      };

      parts.push({
        text: `${modeInstructions[mode]}\n${textPrompt ? `ملاحظة/سؤال التلميذ: ${textPrompt}\n` : ''}${
          studentAttempt ? `محاولة التلميذ:\n${studentAttempt}` : ''
        }`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: BIO_AI_SYSTEM_PROMPT,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      return res.json({ analysis: response.text ?? '' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر تحليل الوثيقة.';
      return res.status(500).json({ error: msg });
    }
  });

  // 3. Scientific Essay (النص العلمي) Rubric Grader
  app.post('/api/bio-ai/grade-essay', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'مفتاح Gemini API غير مُعدّ في الخادم (GEMINI_API_KEY).',
        });
      }

      const { topic, essay } = req.body as { topic: string; essay: string };
      if (!topic || !essay) {
        return res.status(400).json({ error: 'يرجى اختيار الموضوع وكتابة النص العلمي.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `قيّم النص العلمي التالي للتلميذ حول موضوع: "${topic}" وفق شبكة تقييم البكالوريا الجزائرية (المقدمة والإشكالية، العرض والتسلسل، دقة المصطلحات، توظيف الآليات/الوثائق، الخاتمة والاستنتاج).
نص التلميذ:
${essay}`,
        config: {
          systemInstruction: BIO_AI_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              criteria: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: 'اسم المعيار بالعربية' },
                    score: { type: Type.NUMBER, description: 'النقطة المحصل عليها من 4' },
                    maxScore: { type: Type.NUMBER, description: 'العلامة الكاملة للمعيار (4)' },
                    feedback: { type: Type.STRING, description: 'تبرير موضوعي دقيق للدرجة' },
                  },
                  required: ['name', 'score', 'maxScore', 'feedback'],
                },
              },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              corrections: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvedConclusion: { type: Type.STRING, description: 'نموذج مقترح لتحسين الصياغة دون استبدال جهد التلميذ' },
            },
            required: ['criteria', 'strengths', 'corrections', 'improvedConclusion'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر تقييم النص العلمي.';
      return res.status(500).json({ error: msg });
    }
  });

  // 4. AI Diagram Generator (Converts any lesson into structured visual diagram JSON)
  app.post('/api/bio-ai/generate-diagram', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'مفتاح Gemini API غير مُعدّ في الخادم (GEMINI_API_KEY).',
        });
      }

      const { lessonTitle, styleLevel } = req.body as {
        lessonTitle: string;
        styleLevel: 'شامل' | 'مختصر للحفظ' | 'بصري للمبتدئين' | 'مستوى البكالوريا';
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `حوّل درس "${lessonTitle}" إلى مخطط علمي منظم بصيغة "${styleLevel}" وفق المنهاج الجزائري للثالثة ثانوي علوم تجريبية.`,
        config: {
          systemInstruction: BIO_AI_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              nodes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.STRING },
                    label: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    badge: { type: Type.STRING },
                  },
                  required: ['step', 'label', 'detail', 'badge'],
                },
              },
              takeaway: { type: Type.STRING },
            },
            required: ['title', 'subtitle', 'nodes', 'takeaway'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر توليد المخطط.';
      return res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BIO MASTER DZ server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
