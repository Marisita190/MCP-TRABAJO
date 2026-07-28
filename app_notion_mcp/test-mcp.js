import { Client } from '@notionhq/client';
import dotenv from 'dotenv';

dotenv.config();

const notion = new Client({ auth: process.env.NOTION_API_KEY });

async function testNotion() {
  console.log("🔍 Testing Notion API connection...");
  
  // 1. Search page
  const searchRes = await notion.search({ query: 'MCP TALLER' });
  if (!searchRes.results.length) {
    console.log("❌ Page 'MCP TALLER' not found.");
    return;
  }

  const page = searchRes.results[0];
  console.log(`✅ Page Found: "${page.properties?.title?.title?.[0]?.plain_text || 'MCP TALLER'}"`);
  console.log(`📌 Page ID: ${page.id}`);

  // 2. Append test content
  console.log("\n📝 Appending test content to Notion page...");
  const appendRes = await notion.blocks.children.append({
    block_id: page.id,
    children: [
      {
        object: 'block',
        type: 'heading_2',
        heading_2: {
          rich_text: [{ type: 'text', text: { content: '🚀 Servidor MCP Configurado' } }]
        }
      },
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ type: 'text', text: { content: 'Este bloque fue generado mediante el servidor MCP de Notion.' } }]
        }
      },
      {
        object: 'block',
        type: 'to_do',
        to_do: {
          rich_text: [{ type: 'text', text: { content: 'Conectar servidor MCP con cliente de IA' } }],
          checked: true
        }
      },
      {
        object: 'block',
        type: 'to_do',
        to_do: {
          rich_text: [{ type: 'text', text: { content: 'Probar herramientas de búsqueda y lectura' } }],
          checked: false
        }
      }
    ]
  });

  console.log(`✅ ${appendRes.results.length} bloques agregados exitosamente a Notion!`);
}

testNotion().catch(console.error);
