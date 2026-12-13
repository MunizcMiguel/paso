# Templates

A template gives every explanation in a workspace the same look: a header and a
footer on each slide, and slide layouts to start new steps from. It is meant for a
course, a department or a university, so that every topic comes out alike.
[Versión en español](templates.es.md).

## What a template holds

- **Identity**: a name, a logo, four colours (titles and rules, highlights, text,
  secondary text), a serif or sans-serif font, and four fields: course, degree,
  author and license. Each part of the header and footer can be shown or hidden.
- **Layouts**: slides drawn on the Canvas, with named frames as zones, such as
  “figure” and “formulas”. Paso starts with five: Cover, Figure + formulas, Figure +
  notes, Data + figure and Summary.
- **Projects that use it**: every project in the workspace, unless it is left out.

The template belongs to the workspace folder, in `.template`, so it travels with
the projects. See the [data format](data-format.md#template).

## Where it shows

Paso draws the identity itself, at show time, so it applies to every slide at once
and is never part of a drawing:

- in **Present**, the presenter view and the PDF and PowerPoint files: the header
  has the logo, the scene and step titles, the course and the degree; the footer
  has the author, the license and the step number. The drawing is framed between
  them;
- in the dark theme, colours are lightened to stay readable, and the logo sits on
  a white plate.

Zones are guides: their frames show on the Canvas and are hidden in Present and
the exports.

## Making one

1. **Settings › Template…** › **Create template**.
2. Fill in the identity. The preview shows a slide's header and footer as you type.
3. **Save**. The five default layouts are added.
4. **Edit layouts** opens them on the Canvas. Move or resize the frames, rename
   them, add your own, or draw a layout of your own as a new step. A frame's name is
   the zone's name.

**Export…** saves the whole template, logo and layouts included, as one
`.paso-template.json` file; **Import…** loads one into another workspace.

## Using it

- In the step strip, **Add step from layout** (next to **Add step**) adds a step
  that starts from a layout. It is a new slide: it does not carry the drawing before
  it. The steps after it build on it as usual.
- Changing the identity changes every slide. Changing a layout changes only the
  steps made from it afterwards.

## With an agent

Agents read the template with `read_template`. Their instructions ask them to:

1. propose an outline in the chat, one line per step with its title and layout;
2. wait for your approval;
3. create the skeleton: one step per line, with its title, layout and speaker notes;
4. draw each step in its zones.

They never draw the logo, the course or the step number: Paso adds them. See
[the board tools](mcp.md#templates).

## Example

[`examples/mohr-uniovi`](../examples/mohr-uniovi/README.md) is a workspace with a
University of Oviedo template and an explanation of Mohr's circle made with it.
