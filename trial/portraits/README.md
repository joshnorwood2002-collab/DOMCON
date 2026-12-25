# Portraits

Character portraits cut from photographs of the owner's own sketchbook. A file
named `<character id>.jpg` here is used as that character's portrait; any
character without one has a head drawn by code in the same manner. To recast a
drawing, rename its file. `k_figure.jpg` is the standing figure on the cover.

Files named `face_01.jpg`, `face_02.jpg` and so on are not anybody in the cast:
they are heads a player may take as the face of their own protagonist, on the
second leaf of the form a new game begins with. A build without them offers
only heads drawn by code.

The drawings themselves are **not in this repository**: it is public, and they
go in only when the owner says so. Until then the folder holds this note, the
`.jpg` files are ignored by git, and a build made without them (such as the one
the automated checks make) simply draws everybody by code.

`scripts/cut-portraits.py` cuts them from the photographs:

    python3 scripts/cut-portraits.py <folder of photos>
