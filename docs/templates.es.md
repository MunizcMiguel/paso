# Plantillas

Una plantilla da a todas las explicaciones de un espacio de trabajo el mismo
aspecto: una cabecera y un pie en cada diapositiva, y tipos de diapositiva desde los
que empezar pasos nuevos. Está pensada para una asignatura, un departamento o una
universidad, para que todos los temas salgan iguales.
[English version](templates.md).

La interfaz de Paso está en inglés; aquí se citan sus textos tal cual.

## Qué contiene

- **Identidad**: un nombre, un logotipo, cuatro colores (títulos y filetes,
  resaltados, texto y texto secundario), una letra con o sin serifa y cuatro campos:
  asignatura (*course*), titulación (*degree*), autoría (*author*) y licencia
  (*license*). Cada parte de la cabecera y del pie se puede mostrar u ocultar.
- **Tipos de diapositiva** (*layouts*): diapositivas dibujadas en el lienzo, con
  marcos con nombre que hacen de zonas, como «figure» y «formulas». Paso empieza con
  cinco: Cover, Figure + formulas, Figure + notes, Data + figure y Summary.
- **Proyectos que la usan**: todos los del espacio de trabajo, salvo los que se
  excluyan.

La plantilla pertenece a la carpeta del espacio de trabajo, en `.template`, así que
viaja con los proyectos. Véase el [formato de datos](data-format.md#template).

## Dónde se ve

Paso dibuja la identidad él mismo al mostrar, así que vale para todas las
diapositivas a la vez y nunca forma parte de un dibujo:

- en **Present**, en la vista del presentador y en los PDF y PowerPoint: la
  cabecera lleva el logotipo, los títulos de escena y de paso, la asignatura y la
  titulación; el pie, la autoría, la licencia y el número de paso. El dibujo se
  encaja entre ambos;
- en el tema oscuro los colores se aclaran para que se lean, y el logotipo va sobre
  una placa blanca.

Las zonas son guías: sus marcos se ven en el lienzo y se ocultan en Present y en
las exportaciones.

## Crear una

1. **Settings › Template…** › **Create template**.
2. Rellena la identidad. La vista previa muestra la cabecera y el pie mientras
   escribes.
3. **Save**. Se añaden los cinco tipos de diapositiva por defecto.
4. **Edit layouts** los abre en el lienzo. Mueve o cambia el tamaño de los marcos,
   renómbralos, añade otros o dibuja un tipo propio como un paso nuevo. El nombre
   del marco es el de la zona.

**Export…** guarda la plantilla entera, con logotipo y tipos de diapositiva, en un
archivo `.paso-template.json`; **Import…** la carga en otro espacio de trabajo.

## Usarla

- En la tira de pasos, **Add step from layout** (junto a **Add step**) añade un paso
  que empieza desde un tipo de diapositiva. Es una diapositiva nueva: no arrastra el
  dibujo anterior. Los pasos siguientes se construyen sobre él como siempre.
- Cambiar la identidad cambia todas las diapositivas. Cambiar un tipo de
  diapositiva solo cambia los pasos que se creen después a partir de él.

## Con un agente

Los agentes leen la plantilla con `read_template`. Sus instrucciones les piden:

1. proponer un guion en el chat, una línea por paso con su título y su tipo;
2. esperar a que lo apruebes;
3. crear el esqueleto: un paso por línea, con su título, su tipo y sus notas;
4. dibujar cada paso en sus zonas.

Nunca dibujan el logotipo, la asignatura ni el número de paso: los pone Paso.
Véanse [las herramientas del tablero](mcp.md#templates).

## Ejemplo

[`examples/mohr-uniovi`](../examples/mohr-uniovi/README.md) es un espacio de
trabajo con una plantilla de la Universidad de Oviedo y una explicación del círculo
de Mohr hecha con ella.
