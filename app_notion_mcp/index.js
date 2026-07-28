import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Client } from '@notionhq/client';
import dotenv from 'dotenv';

dotenv.config();

const apiKey = process.env.NOTION_API_KEY;
if (!apiKey) {
  console.error("CRITICAL ERROR: NOTION_API_KEY environment variable is not defined.");
  process.exit(1);
}

const notion = new Client({ auth: apiKey });

const server = new Server(
  {
    name: 'app-notion-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define MCP Tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'notion_search',
        description: 'Search for pages or databases in the shared Notion workspace.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search term (optional)' },
            filter_object: { type: 'string', enum: ['page', 'database'], description: 'Filter by object type' },
            page_size: { type: 'number', description: 'Maximum number of results to return (max 100, default 10)' }
          }
        }
      },
      {
        name: 'notion_get_page',
        description: 'Retrieve metadata and properties of a specific Notion page.',
        inputSchema: {
          type: 'object',
          properties: {
            page_id: { type: 'string', description: 'The UUID of the Notion page' }
          },
          required: ['page_id']
        }
      },
      {
        name: 'notion_get_block_children',
        description: 'Retrieve blocks (paragraphs, headings, lists, etc.) inside a page or block.',
        inputSchema: {
          type: 'object',
          properties: {
            block_id: { type: 'string', description: 'The ID of the parent page or block' },
            page_size: { type: 'number', description: 'Number of blocks to retrieve (default 50)' }
          },
          required: ['block_id']
        }
      },
      {
        name: 'notion_append_paragraph',
        description: 'Append a simple text paragraph or note to a Notion page or block.',
        inputSchema: {
          type: 'object',
          properties: {
            block_id: { type: 'string', description: 'Page or block ID where content will be appended' },
            text: { type: 'string', description: 'The text content to append' }
          },
          required: ['block_id', 'text']
        }
      },
      {
        name: 'notion_append_todo',
        description: 'Append a to-do item (checkbox) to a Notion page or block.',
        inputSchema: {
          type: 'object',
          properties: {
            block_id: { type: 'string', description: 'Page or block ID' },
            text: { type: 'string', description: 'Task label/text' },
            checked: { type: 'boolean', description: 'Whether the to-do item is checked (default false)' }
          },
          required: ['block_id', 'text']
        }
      },
      {
        name: 'notion_create_page',
        description: 'Create a new page inside a parent page.',
        inputSchema: {
          type: 'object',
          properties: {
            parent_page_id: { type: 'string', description: 'The parent page ID' },
            title: { type: 'string', description: 'Title of the new page' }
          },
          required: ['parent_page_id', 'title']
        }
      }
    ]
  };
});

// Handle Tool Executions
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'notion_search': {
        const query = args?.query || '';
        const pageSize = args?.page_size || 10;
        const filter = args?.filter_object ? { value: args.filter_object, property: 'object' } : undefined;
        
        const response = await notion.search({
          query,
          filter,
          page_size: pageSize
        });

        const formatted = response.results.map(item => ({
          id: item.id,
          object: item.object,
          title: item.object === 'page' 
            ? (item.properties?.title?.title?.[0]?.plain_text || item.properties?.Name?.title?.[0]?.plain_text || 'Untitled')
            : (item.title?.[0]?.plain_text || 'Untitled Database'),
          url: item.url,
          last_edited_time: item.last_edited_time
        }));

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ count: formatted.length, results: formatted }, null, 2)
            }
          ]
        };
      }

      case 'notion_get_page': {
        const response = await notion.pages.retrieve({ page_id: args.page_id });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(response, null, 2)
            }
          ]
        };
      }

      case 'notion_get_block_children': {
        const response = await notion.blocks.children.list({
          block_id: args.block_id,
          page_size: args.page_size || 50
        });

        const blocks = response.results.map(b => {
          let text = '';
          if (b.type === 'paragraph') text = b.paragraph?.rich_text?.[0]?.plain_text || '';
          else if (b.type === 'heading_1') text = `# ${b.heading_1?.rich_text?.[0]?.plain_text || ''}`;
          else if (b.type === 'heading_2') text = `## ${b.heading_2?.rich_text?.[0]?.plain_text || ''}`;
          else if (b.type === 'heading_3') text = `### ${b.heading_3?.rich_text?.[0]?.plain_text || ''}`;
          else if (b.type === 'to_do') text = `[${b.to_do?.checked ? 'x' : ' '}] ${b.to_do?.rich_text?.[0]?.plain_text || ''}`;
          else if (b.type === 'bulleted_list_item') text = `• ${b.bulleted_list_item?.rich_text?.[0]?.plain_text || ''}`;
          
          return {
            id: b.id,
            type: b.type,
            text,
            has_children: b.has_children
          };
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ total: blocks.length, blocks }, null, 2)
            }
          ]
        };
      }

      case 'notion_append_paragraph': {
        const response = await notion.blocks.children.append({
          block_id: args.block_id,
          children: [
            {
              object: 'block',
              type: 'paragraph',
              paragraph: {
                rich_text: [
                  {
                    type: 'text',
                    text: { content: args.text }
                  }
                ]
              }
            }
          ]
        });

        return {
          content: [
            {
              type: 'text',
              text: `Paragraph appended successfully. Block ID: ${response.results[0]?.id}`
            }
          ]
        };
      }

      case 'notion_append_todo': {
        const response = await notion.blocks.children.append({
          block_id: args.block_id,
          children: [
            {
              object: 'block',
              type: 'to_do',
              to_do: {
                rich_text: [
                  {
                    type: 'text',
                    text: { content: args.text }
                  }
                ],
                checked: Boolean(args.checked)
              }
            }
          ]
        });

        return {
          content: [
            {
              type: 'text',
              text: `To-do item appended successfully. Block ID: ${response.results[0]?.id}`
            }
          ]
        };
      }

      case 'notion_create_page': {
        const response = await notion.pages.create({
          parent: { page_id: args.parent_page_id },
          properties: {
            title: {
              title: [
                {
                  text: { content: args.title }
                }
              ]
            }
          }
        });

        return {
          content: [
            {
              type: 'text',
              text: `Page created successfully! ID: ${response.id}\nURL: ${response.url}`
            }
          ]
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: `Error executing ${name}: ${error.message}`
        }
      ]
    };
  }
});

// Start Server with Stdio Transport
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Notion MCP Server active and running on stdio.");
}

main().catch(err => {
  console.error("Fatal error starting Notion MCP Server:", err);
  process.exit(1);
});
