import { useCallback, useEffect, useRef, useState } from 'react'

const GRID_SIZE = 20
const CELL_SIZE = 20
const CANVAS_SIZE = GRID_SIZE * CELL_SIZE
const TICK_MS = 120

type Point = { x: number; y: number }
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'

const DIRECTION_VECTORS: Record<Direction, Point> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
}

const OPPOSITE: Record<Direction, Direction> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
}

const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  w: 'UP',
  s: 'DOWN',
  a: 'LEFT',
  d: 'RIGHT',
}

function randomCell(exclude: Point[]): Point {
  let cell: Point
  do {
    cell = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    }
  } while (exclude.some((p) => p.x === cell.x && p.y === cell.y))
  return cell
}

function initialSnake(): Point[] {
  const startY = Math.floor(GRID_SIZE / 2)
  return [
    { x: 8, y: startY },
    { x: 7, y: startY },
    { x: 6, y: startY },
  ]
}

interface SnakeGameProps {
  onGameOver: (score: number) => void
}

export default function SnakeGame({ onGameOver }: SnakeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const snakeRef = useRef<Point[]>(initialSnake())
  const directionRef = useRef<Direction>('RIGHT')
  const nextDirectionRef = useRef<Direction>('RIGHT')
  const foodRef = useRef<Point>(randomCell(initialSnake()))
  const scoreRef = useRef(0)
  const [score, setScore] = useState(0)
  const [gameOver, setGameOver] = useState(false)
  const [running, setRunning] = useState(false)

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#111'
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

    ctx.fillStyle = '#4ade80'
    for (const segment of snakeRef.current) {
      ctx.fillRect(segment.x * CELL_SIZE, segment.y * CELL_SIZE, CELL_SIZE - 1, CELL_SIZE - 1)
    }

    ctx.fillStyle = '#f87171'
    ctx.fillRect(
      foodRef.current.x * CELL_SIZE,
      foodRef.current.y * CELL_SIZE,
      CELL_SIZE - 1,
      CELL_SIZE - 1,
    )
  }, [])

  const resetGame = useCallback(() => {
    snakeRef.current = initialSnake()
    directionRef.current = 'RIGHT'
    nextDirectionRef.current = 'RIGHT'
    foodRef.current = randomCell(snakeRef.current)
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setRunning(true)
    draw()
  }, [draw])

  useEffect(() => {
    draw()
  }, [draw])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const nextDir = KEY_TO_DIRECTION[e.key]
      if (!nextDir) return
      e.preventDefault()
      if (nextDir !== OPPOSITE[directionRef.current]) {
        nextDirectionRef.current = nextDir
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!running) return

    const interval = setInterval(() => {
      directionRef.current = nextDirectionRef.current
      const vector = DIRECTION_VECTORS[directionRef.current]
      const head = snakeRef.current[0]
      const newHead: Point = { x: head.x + vector.x, y: head.y + vector.y }

      const hitWall =
        newHead.x < 0 || newHead.x >= GRID_SIZE || newHead.y < 0 || newHead.y >= GRID_SIZE
      const hitSelf = snakeRef.current.some((p) => p.x === newHead.x && p.y === newHead.y)

      if (hitWall || hitSelf) {
        setRunning(false)
        setGameOver(true)
        onGameOver(scoreRef.current)
        return
      }

      const ateFood = newHead.x === foodRef.current.x && newHead.y === foodRef.current.y
      const newSnake = [newHead, ...snakeRef.current]
      if (ateFood) {
        foodRef.current = randomCell(newSnake)
        scoreRef.current += 1
        setScore(scoreRef.current)
      } else {
        newSnake.pop()
      }
      snakeRef.current = newSnake
      draw()
    }, TICK_MS)

    return () => clearInterval(interval)
  }, [running, draw, onGameOver])

  return (
    <div className="snake-game">
      <div className="game-header">
        <span>Score: {score}</span>
        {!running && <button onClick={resetGame}>{gameOver ? 'Play again' : 'Start'}</button>}
      </div>
      <canvas ref={canvasRef} width={CANVAS_SIZE} height={CANVAS_SIZE} />
      {gameOver && <p className="game-over">Game over! Final score: {score}</p>}
      {!running && !gameOver && <p className="hint">Use arrow keys or WASD to move.</p>}
    </div>
  )
}
