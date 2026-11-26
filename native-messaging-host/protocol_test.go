package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"testing"
)

type oneByteReader struct {
	reader io.Reader
}

func (r oneByteReader) Read(p []byte) (int, error) {
	if len(p) > 1 {
		p = p[:1]
	}
	return r.reader.Read(p)
}

func frame(payload []byte) []byte {
	header := make([]byte, 4)
	binary.LittleEndian.PutUint32(header, uint32(len(payload)))
	return append(header, payload...)
}

func TestReadMessageHandlesShortReads(t *testing.T) {
	payload := []byte(`{"type":"PING"}`)
	body, err := readMessage(oneByteReader{bytes.NewReader(frame(payload))})
	if err != nil {
		t.Fatalf("readMessage: %v", err)
	}
	if !bytes.Equal(body, payload) {
		t.Fatalf("body = %q, want %q", body, payload)
	}
}

func TestReadMessageRejectsOversizedFrames(t *testing.T) {
	header := make([]byte, 4)
	binary.LittleEndian.PutUint32(header, maxMessageBytes+1)

	_, err := readMessage(bytes.NewReader(header))
	if !errors.Is(err, ErrMessageTooLarge) {
		t.Fatalf("err = %v, want ErrMessageTooLarge", err)
	}
}

func TestReadMessageRejectsEmptyFrames(t *testing.T) {
	header := make([]byte, 4)

	_, err := readMessage(bytes.NewReader(header))
	if !errors.Is(err, ErrEmptyMessage) {
		t.Fatalf("err = %v, want ErrEmptyMessage", err)
	}
}

func TestReadMessageReturnsEOF(t *testing.T) {
	_, err := readMessage(bytes.NewReader(nil))
	if !errors.Is(err, io.EOF) {
		t.Fatalf("err = %v, want EOF", err)
	}
}

func TestWriteMessageRoundTrip(t *testing.T) {
	var buffer bytes.Buffer
	writer := bufio.NewWriter(&buffer)
	response := Response{ProtocolVersion: protocolVersion, Success: true, RulesCount: 3}

	if err := writeMessage(writer, response); err != nil {
		t.Fatalf("writeMessage: %v", err)
	}

	body, err := readMessage(bytes.NewReader(buffer.Bytes()))
	if err != nil {
		t.Fatalf("readMessage: %v", err)
	}
	if !bytes.Contains(body, []byte(`"rulesCount":3`)) {
		t.Fatalf("unexpected body: %s", body)
	}
}

func TestWriteMessageRejectsOversizedResponse(t *testing.T) {
	var buffer bytes.Buffer
	writer := bufio.NewWriter(&buffer)
	huge := make([]byte, maxMessageBytes+1)
	for i := range huge {
		huge[i] = 'a'
	}

	err := writeMessage(writer, Response{Success: true, Error: string(huge)})
	if !errors.Is(err, ErrMessageTooLarge) {
		t.Fatalf("err = %v, want ErrMessageTooLarge", err)
	}
}
