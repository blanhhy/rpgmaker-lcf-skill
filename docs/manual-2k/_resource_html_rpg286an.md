# Key Input Processing

[Key Input Processing]

 

Function

- Converts the key pressed by the player into a key code (numerical value) and stores it in a variable.

- It is also possible to wait for the player to press a specific key.

 

Settings

[图:bm213.gif]

 

| Function Key | Key Code |
|---|---|
| None | 0 |
| Down | 1 |
| Left | 2 |
| Right | 3 |
| Up | 4 |
| Select | 5 |
| Cancel | 6 |
| Shift | 7 |

 

- Specify the variable to receive the key code under [Variable to receive key code]. The variable to use can be selected from the [Variables] window which can be opened by clicking the [...] button.1

- Under [Allowed keys], specify the keys for which to allow input for the processing of this command. Disabled (unchecked) keys will not be accepted as input.

- If [Wait for Key Input] under [Options] is enabled, processing will not continue until a key is pressed. This is set to active by default.
